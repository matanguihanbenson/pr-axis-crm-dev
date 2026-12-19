"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { resolveClientIp } from "@/lib/auth/client-ip";
import { bookingIcs } from "@/lib/booking-ics";
import { isSignedInAdmin } from "@/lib/auth/session";
import {
  buildBookingDays,
  bookingSettingsFrom,
  bookingSlotSettingsFrom,
  fullDayMessage,
  fullHourMessage,
  hourInZone,
  dateInZone,
  type BookingDay,
  type BookingSlotSettings,
  type MeetingMethod,
} from "@/lib/booking";
import { recordBookingAttempt } from "@/lib/db/booking-attempts";
import {
  BOOKING_FORM_MAX_AGE_MS,
  BOOKING_FORM_TOO_FAST,
  BOOKING_LINK_INACTIVE,
  BOOKING_SERVICE_UNAVAILABLE,
  BOOKING_SLOT_TAKEN,
  MIN_BOOKING_SUBMIT_MS,
  bookingFormElapsed,
} from "@/lib/booking-link";
import {
  createPublicBooking,
  listBookingCounts,
  listPublicBookingServices,
  resolvePublicBookingLink,
} from "@/lib/db/booking";
import {
  enterBookingQueue,
  leaveBookingQueue,
  readBookingQueueState,
  type BookingQueueState,
} from "@/lib/db/booking-queue";
import type { Result } from "@/lib/db/result";
import { toAppError } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import { triggerBookingCreated } from "@/lib/n8n/triggers";
import { fireAutomationTrigger } from "@/lib/automations-hooks";
import { guardAction } from "@/lib/http/action-guard";
import { enforcePublicAbuseLimit } from "@/lib/security/public-abuse";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { isMonthKey } from "@/lib/utils/calendar-week";

const phonePattern = /^\+?[0-9][0-9\s().-]{6,19}$/;
const slugField = z.string().trim().min(1).max(80);

const bookingSchema = z.object({
  slug: slugField,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date."),
  start: z.string().datetime({ message: "Choose a time." }).nullish(),
  name: z.string().trim().min(1, "Enter your name.").max(120, "Name is too long."),
  phone: z
    .string()
    .trim()
    .min(7, "Enter a phone number with a country code.")
    .max(20, "Phone number is too long.")
    .regex(phonePattern, "Enter a phone number with a country code."),
  email: z
    .string()
    .trim()
    .max(254, "Email is too long.")
    .email("Enter a valid email address."),
  meeting: z.string().trim().min(1, "Choose how you'll meet.").max(80, "Choose how you'll meet."),
  notes: z
    .string()
    .trim()
    .max(500, "Keep the note under 500 characters.")
    .optional(),
  serviceId: z.string().trim().uuid("Choose a service.").nullish(),
  formStartedAt: z.string().datetime({ message: "Refresh the page and try again." }),
  isTest: z.boolean(),
  token: z.string().trim().min(16).max(64).nullish(),
  website: z.string().max(200).optional(),
});

const queueSchema = z.object({
  slug: slugField,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  start: z.string().datetime(),
  token: z.string().trim().min(16).max(64),
});

export type BookingInput = z.input<typeof bookingSchema>;
export type BookingResult = {
  error: string | null;
  when: string | null;
  meetingMethod?: MeetingMethod;
  ics?: string;
  /** Where the customer changes or cancels, when the booking carries a token. */
  managePath?: string;
};
export type QueueInput = z.input<typeof queueSchema>;
export type QueueResult = { error: string | null; state: BookingQueueState | null };

/**
 * Booking actions carry a sessionless visitor, so the key is the address and
 * the slug. The durable booking_attempts store still owns the 10 per hour
 * booking budget; these are burst guards with a size cap and a wall clock.
 */
const BOOKING_ACTION_LIMIT = { maxBytes: 4 * 1024, timeoutMs: 30_000 } as const;
const QUEUE_ACTION_LIMIT = { maxBytes: 2 * 1024, timeoutMs: 20_000 } as const;

function slotLabel(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(new Date(iso));
}

function dayLabel(date: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone,
  }).format(new Date(`${date}T12:00:00Z`));
}

async function liveDays(
  slug: string,
  month?: string,
): Promise<
  | {
      ok: true;
      tenantId: string;
      timeZone: string;
      settings: BookingSlotSettings;
      days: BookingDay[];
      businessName: string;
    }
  | { ok: false; error: string }
> {
  const resolved = await resolvePublicBookingLink(slug);
  if (!resolved.ok) {
    return {
      ok: false,
      error: await failAction(resolved.error, { module: "booking" }, "The booking page could not be loaded. Try again."),
    };
  }
  if (resolved.data.state === "inactive") return { ok: false, error: BOOKING_LINK_INACTIVE };
  if (resolved.data.state !== "ok") {
    return { ok: false, error: "Booking is not available for this account." };
  }
  const tenant = resolved.data.tenant;

  const timeZone = tenant.timezone || "UTC";
  const settings = bookingSlotSettingsFrom(tenant);
  const counts = await listBookingCounts(tenant.id, timeZone, month);
  if (!counts.ok) {
    return {
      ok: false,
      error: await failAction(counts.error, { tenantId: tenant.id, module: "booking" }),
    };
  }

  return {
    ok: true,
    tenantId: tenant.id,
    businessName: tenant.business_name,
    timeZone,
    settings,
    days: buildBookingDays(
      tenant.business_hours,
      timeZone,
      counts.data,
      settings,
      new Date(),
      month,
    ),
  };
}

const monthSchema = z.object({
  slug: slugField,
  month: z.string().refine(isMonthKey),
});

export type MonthInput = z.input<typeof monthSchema>;
export type MonthResult = { error: string | null; days: BookingDay[] };

/** One month's availability, read on its own when the visitor changes month. */
export async function monthDaysAction(input: MonthInput): Promise<MonthResult> {
  const parsed = monthSchema.safeParse(input);
  if (!parsed.success) return { error: "Choose a month.", days: [] };

  const address = resolveClientIp(await headers());
  const guarded = await guardAction(
    {
      scope: "booking-month",
      key: `${address}:${parsed.data.slug}`,
      limit: 30,
      windowMs: 60_000,
      payload: parsed.data,
      ...BOOKING_ACTION_LIMIT,
      maxBytes: 2 * 1024,
    },
    () => liveDays(parsed.data.slug, parsed.data.month),
  );
  if (!guarded.ok) {
    return {
      error:
        guarded.refusal.reason === "rate_limited"
          ? "Too many requests. Try again in a minute."
          : guarded.refusal.message,
      days: [],
    };
  }

  const live = guarded.value;
  if (!live.ok) return { error: live.error, days: [] };
  return { error: null, days: live.days };
}

export async function createBookingAction(input: BookingInput): Promise<BookingResult> {
  const parsed = bookingSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Check the details and try again.", when: null };
  }
  const values = parsed.data;

  // A filled honeypot is a bot. It gets a success-shaped answer and no write.
  if (values.website) return { error: null, when: null };

  const elapsed = bookingFormElapsed(values.formStartedAt);
  if (
    !Number.isFinite(elapsed) ||
    elapsed < MIN_BOOKING_SUBMIT_MS ||
    elapsed > BOOKING_FORM_MAX_AGE_MS
  ) {
    return { error: BOOKING_FORM_TOO_FAST, when: null };
  }

  const address = resolveClientIp(await headers());

  if (values.isTest && !(await isSignedInAdmin())) {
    return { error: "Test mode is only available to a signed-in admin.", when: null };
  }

  const abuse = await enforcePublicAbuseLimit("bookingSubmit", address);
  if (!abuse.ok) return { error: abuse.error, when: null };

  const guarded = await guardAction(
    {
      scope: "booking-create",
      key: `${address}:${values.slug}`,
      limit: 10,
      windowMs: 60 * 60 * 1000,
      payload: values,
      ...BOOKING_ACTION_LIMIT,
    },
    async () => {
      let tenantId: string | null = null;
      try {
    // The visitor can book in another month, so the live re-check reads that month.
    const live = await liveDays(values.slug, values.date.slice(0, 7));
    if (!live.ok) return { error: live.error, when: null };
    tenantId = live.tenantId;
    const { days, timeZone, settings, businessName } = live;

    const services = await listPublicBookingServices(tenantId);
    if (!services.ok) {
      return {
        error: await failAction(services.error, { tenantId, module: "booking" }),
        when: null,
      };
    }
    let chosenService: (typeof services.data)[number] | null = null;
    if (values.serviceId) {
      chosenService = services.data.find((service) => service.id === values.serviceId) ?? null;
      if (!chosenService) return { error: BOOKING_SERVICE_UNAVAILABLE, when: null };
    } else if (services.data.length > 0) {
      return { error: "Choose a service.", when: null };
    }

    // The durable count survives a deploy and covers every instance. A store
    // failure refuses the booking, because an unchecked write can spend the
    // client's SMS or email credit.
    const attempt = await recordBookingAttempt(address, tenantId);
    if (!attempt.ok) {
      return {
        error: await failAction(attempt.error, { tenantId, module: "booking" }),
        when: null,
      };
    }
    if (!attempt.data.allowed) {
      return { error: "Too many booking attempts. Try again in an hour.", when: null };
    }

    const now = new Date();
    if (
      (values.start && Date.parse(values.start) <= now.getTime()) ||
      (!values.start && values.date < dateInZone(now, timeZone))
    ) {
      return { error: "That time is no longer available. Choose another time.", when: null };
    }

    const day = days.find((entry) => entry.date === values.date);
    if (!day) return { error: "That date is no longer available. Choose another date.", when: null };

    if (!values.start && day.full) {
      return { error: fullDayMessage(day.longLabel), when: null };
    }
    if (!values.start && day.hourRequired) {
      return { error: "Choose a time.", when: null };
    }

    // The offered methods are re-read here, so a page left open while the
    // business turned a method off cannot book it.
    const meeting = settings.meetingMethods.find((method) => method.id === values.meeting);
    if (!meeting) return { error: "Choose how you'll meet.", when: null };

    const selectedHour = values.start
      ? (day.hours.find((entry) => entry.slots.some((slot) => slot.start === values.start)) ??
        null)
      : null;

    if (values.start && !day.slots.some((entry) => entry.start === values.start)) {
      return {
        error: day.full
          ? fullDayMessage(day.longLabel)
          : selectedHour?.full
            ? fullHourMessage(selectedHour.label)
            : "That time is no longer available. Choose another time.",
        when: null,
      };
    }

    const booking = await createPublicBooking({
      tenantId,
      name: values.name,
      phone: values.phone,
      email: values.email,
      startsAt: values.start ?? null,
      bookingDate: values.date,
      slotMinutes: settings.slotMinutes,
      isTest: values.isTest,
      meetingMethod: meeting,
      token: values.token ?? null,
      notes: values.notes ?? null,
      serviceId: chosenService?.id ?? null,
    });
    if (!booking.ok) {
      const reason = booking.error.detail.reason;
      if (reason === "slot_taken") {
        return { error: BOOKING_SLOT_TAKEN, when: null };
      }
      if (reason === "hour_full") {
        return {
          error: selectedHour
            ? fullHourMessage(selectedHour.label)
            : "That time is no longer available. Choose another time.",
          when: null,
        };
      }
      if (reason === "service_unavailable") {
        return { error: BOOKING_SERVICE_UNAVAILABLE, when: null };
      }
      if (reason === "inactive") {
        return { error: BOOKING_LINK_INACTIVE, when: null };
      }
      if (reason === "hold_required") {
        return {
          error: selectedHour?.full
            ? fullHourMessage(selectedHour.label)
            : "That time is no longer available. Choose another time.",
          when: null,
        };
      }
      if (reason === "day_full") {
        return { error: fullDayMessage(day.longLabel), when: null };
      }
      if (reason === "unavailable") {
        return { error: "Booking is not available for this account.", when: null };
      }
      return { error: await failAction(booking.error, { tenantId, module: "booking" }), when: null };
    }

    if (values.start && values.token) {
      await leaveBookingQueue(tenantId, values.date, hourInZone(new Date(values.start), timeZone), values.token);
    }

    // The booking is committed, so a trigger failure must not fail the visitor.
    // A test booking has no contact and must send nothing anywhere.
    const admin = getAdminSupabase();
    if (admin && !values.isTest && booking.data.contactId) {
      await triggerBookingCreated(
        admin,
        tenantId,
        booking.data.contactId,
        booking.data.appointmentId,
      );
      await fireAutomationTrigger({
        tenantId,
        triggerType: "booking_created",
        sourceRecordId: booking.data.appointmentId,
        contactId: booking.data.contactId,
      });
      await fireAutomationTrigger({
        tenantId,
        triggerType: "visit_coming_up",
        sourceRecordId: booking.data.appointmentId,
        contactId: booking.data.contactId,
      });
    }

    return {
      error: null,
      when: values.start ? slotLabel(values.start, timeZone) : dayLabel(values.date, timeZone),
      meetingMethod: meeting,
      ...(booking.data.manageToken && !values.isTest
        ? { managePath: `/manage/${booking.data.manageToken}` }
        : {}),
      ...(values.start
        ? {
            ics: bookingIcs({
              appointmentId: booking.data.appointmentId,
              startsAt: values.start,
              minutes: settings.slotMinutes,
              businessName,
              method: meeting,
            }),
          }
        : {}),
    };
      } catch (cause) {
        const error = toAppError(cause, "CRM_BOOKING_SAVE_FAILED");
        return { error: await failAction(error, { tenantId, module: "booking" }), when: null };
      }
    },
  );

  if (!guarded.ok) {
    return { error: guarded.refusal.message, when: null };
  }
  return guarded.value;
}

type QueueValues = z.infer<typeof queueSchema>;

function parseQueue(input: QueueInput): QueueValues | null {
  const parsed = queueSchema.safeParse(input);
  return parsed.success ? parsed.data : null;
}

async function queueCall(
  values: QueueValues,
  call: (
    tenantId: string,
    date: string,
    hour: number,
    token: string,
  ) => Promise<Result<BookingQueueState>>,
  requiresQueue = true,
): Promise<QueueResult> {
  const resolved = await resolvePublicBookingLink(values.slug);
  if (!resolved.ok) {
    return {
      error: await failAction(
        resolved.error,
        { module: "booking" },
        "The booking page could not be loaded. Try again.",
      ),
      state: null,
    };
  }
  if (resolved.data.state === "inactive") return { error: BOOKING_LINK_INACTIVE, state: null };
  if (resolved.data.state !== "ok") {
    return { error: "Booking is not available for this account.", state: null };
  }
  const tenant = resolved.data.tenant;

  const settings = bookingSettingsFrom(tenant);
  if (requiresQueue && (settings.maxPerHour === null || settings.maxPerHour <= 1)) {
    return { error: null, state: { status: "none", position: 0, inside: 0 } };
  }

  const timeZone = tenant.timezone || "UTC";
  const start = new Date(values.start);
  if (dateInZone(start, timeZone) !== values.date) {
    return { error: "Choose a time again.", state: null };
  }

  const hour = hourInZone(start, timeZone);
  const result = await call(tenant.id, values.date, hour, values.token);
  if (!result.ok) {
    return {
      error: await failAction(result.error, { tenantId: tenant.id, module: "booking" }),
      state: null,
    };
  }
  return { error: null, state: result.data };
}

export async function enterQueueAction(input: QueueInput): Promise<QueueResult> {
  const values = parseQueue(input);
  if (!values) return { error: "Choose a time again.", state: null };

  const address = resolveClientIp(await headers());
  const guarded = await guardAction(
    {
      scope: "booking-queue-enter",
      key: `${address}:${values.slug}`,
      limit: 10,
      windowMs: 60_000,
      payload: values,
      ...QUEUE_ACTION_LIMIT,
    },
    () => queueCall(values, enterBookingQueue),
  );
  if (!guarded.ok) {
    return { error: "Too many queue requests. Try again in a minute.", state: null };
  }
  return guarded.value;
}

export async function queueStatusAction(input: QueueInput): Promise<QueueResult> {
  const values = parseQueue(input);
  if (!values) return { error: "Choose a time again.", state: null };

  const address = resolveClientIp(await headers());
  const guarded = await guardAction(
    {
      scope: "booking-queue-status",
      key: `${address}:${values.slug}`,
      limit: 30,
      windowMs: 60_000,
      payload: values,
      ...QUEUE_ACTION_LIMIT,
    },
    () => queueCall(values, readBookingQueueState),
  );
  if (!guarded.ok) {
    return { error: "Too many queue requests. Try again in a minute.", state: null };
  }
  return guarded.value;
}

export async function leaveQueueAction(input: QueueInput): Promise<QueueResult> {
  const values = parseQueue(input);
  if (!values) return { error: "Choose a time again.", state: null };

  const address = resolveClientIp(await headers());
  const guarded = await guardAction(
    {
      scope: "booking-queue-leave",
      key: `${address}:${values.slug}`,
      limit: 10,
      windowMs: 60_000,
      payload: values,
      ...QUEUE_ACTION_LIMIT,
    },
    () => queueCall(values, leaveBookingQueue, false),
  );
  if (!guarded.ok) {
    return { error: "Too many queue requests. Try again in a minute.", state: null };
  }
  return guarded.value;
}
