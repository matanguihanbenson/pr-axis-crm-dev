"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { isSignedInAdmin } from "@/lib/auth/session";
import { buildBookingDays } from "@/lib/booking";
import {
  createPublicBooking,
  getPublicBookingTenant,
  listRealBookingStarts,
} from "@/lib/db/booking";
import { AppError } from "@/lib/errors";
import { triggerBookingCreated } from "@/lib/n8n/triggers";
import { getAdminSupabase } from "@/lib/supabase/admin";

const phonePattern = /^\+?[0-9][0-9\s().-]{6,19}$/;

const bookingSchema = z.object({
  slug: z.string().trim().min(1).max(80),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date."),
  start: z.string().datetime({ message: "Choose a time." }),
  name: z.string().trim().min(1, "Enter your name.").max(120, "Name is too long."),
  phone: z
    .string()
    .trim()
    .min(7, "Enter a phone number with a country code.")
    .max(20, "Phone number is too long.")
    .regex(phonePattern, "Enter a phone number with a country code."),
  email: z.string().trim().email("Enter a valid email address."),
  isTest: z.boolean(),
  website: z.string().max(0, "The booking could not be saved.").optional(),
});

export type BookingInput = z.input<typeof bookingSchema>;
export type BookingResult = { error: string | null; when: string | null };

/**
 * Public forms are limited per address. The counter lives in this process, so
 * it resets on a deploy and is not shared between instances; a shared store is
 * needed before the booking page takes real traffic.
 */
const attempts = new Map<string, number[]>();
const ATTEMPT_LIMIT = 10;
const ATTEMPT_WINDOW_MS = 60 * 60 * 1000;

function rateLimited(key: string): boolean {
  const now = Date.now();
  const recent = (attempts.get(key) ?? []).filter((at) => now - at < ATTEMPT_WINDOW_MS);
  recent.push(now);
  attempts.set(key, recent);
  return recent.length > ATTEMPT_LIMIT;
}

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

export async function createBookingAction(input: BookingInput): Promise<BookingResult> {
  const parsed = bookingSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Check the details and try again.", when: null };
  }
  const values = parsed.data;

  // A filled honeypot is a bot. It gets a success-shaped answer and no write.
  if (values.website) return { error: null, when: null };

  const headerList = await headers();
  const forwarded = headerList.get("x-forwarded-for") ?? "unknown";
  const address = forwarded.split(",")[0]?.trim() || "unknown";
  if (rateLimited(`${address}:${values.slug}`)) {
    return { error: "Too many booking attempts. Try again in an hour.", when: null };
  }

  if (values.isTest && !(await isSignedInAdmin())) {
    return { error: "Test mode is only available to a signed-in admin.", when: null };
  }

  try {
    const tenant = await getPublicBookingTenant(values.slug);
    if (!tenant.ok) return { error: tenant.error.message, when: null };
    if (!tenant.data) return { error: "This booking page does not exist.", when: null };

    const timeZone = tenant.data.timezone || "UTC";
    const taken = await listRealBookingStarts(
      tenant.data.id,
      new Date(Date.now() - 60 * 60_000).toISOString(),
      new Date(Date.now() + 16 * 24 * 60 * 60_000).toISOString(),
    );
    if (!taken.ok) return { error: taken.error.message, when: null };

    // The slot list is rebuilt here so a tampered request cannot book a time
    // outside the tenant's hours or on top of someone else.
    const days = buildBookingDays(tenant.data.business_hours, timeZone, taken.data);
    const day = days.find((entry) => entry.date === values.date);
    const slot = day?.slots.find((entry) => entry.start === values.start);
    if (!slot) {
      return { error: "That time is no longer available. Choose another time.", when: null };
    }

    const booking = await createPublicBooking({
      tenantId: tenant.data.id,
      name: values.name,
      phone: values.phone,
      email: values.email,
      startsAt: slot.start,
      timeZone,
      isTest: values.isTest,
    });
    if (!booking.ok) return { error: booking.error.message, when: null };

    // The booking is committed, so a trigger failure must not fail the visitor.
    const admin = getAdminSupabase();
    if (admin) {
      await triggerBookingCreated(
        admin,
        tenant.data.id,
        booking.data.contactId,
        booking.data.appointmentId,
      );
    }

    return { error: null, when: slotLabel(slot.start, timeZone) };
  } catch (cause) {
    return {
      error:
        cause instanceof AppError ? cause.message : "The booking could not be saved. Try again.",
      when: null,
    };
  }
}
