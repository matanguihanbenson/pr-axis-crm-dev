import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { fireVisitReminderRescheduled } from "@/lib/automations-hooks";
import { AppError } from "@/lib/errors";
import { logHealthEvent } from "@/lib/errors/log";
import { manageCutoffHours, manageStateFor, type ManageState } from "@/lib/appointment-manage";
import type { MeetingMethod } from "@/lib/booking";
import { meetingMethodsFrom } from "@/lib/booking";
import { sendMail } from "@/lib/mail/send";
import { platformFromAddress } from "@/lib/mail/test-message";
import { query, type Result } from "./result";

export type ManagedBooking = {
  appointmentId: string;
  tenantId: string;
  slug: string;
  businessName: string;
  businessPhone: string | null;
  timeZone: string;
  startsAt: string;
  endsAt: string;
  status: string;
  isTest: boolean;
  meeting: MeetingMethod | null;
  updatedAt: string;
  cutoffHours: number;
  state: ManageState;
};

type ManagedRow = {
  id: string;
  tenant_id: string;
  starts_at: string;
  ends_at: string;
  status: string;
  is_test: boolean;
  meeting_method: unknown;
  updated_at: string;
  tenants: {
    slug: string;
    business_name: string;
    business_phone: string | null;
    timezone: string | null;
    booking_meeting_methods: unknown;
  } | null;
};

export const MANAGE_TOKEN_PATTERN = /^[0-9a-f]{48}$/;

export function isManageTokenFormat(token: string): boolean {
  return MANAGE_TOKEN_PATTERN.test(token);
}

/**
 * The token is the whole proof, and this read is the only way into a booking.
 * The service role is used because a visitor with a token has no session, and
 * the token itself is the tenant filter, so no caller chooses a business. A
 * stranger's token finds nothing, the row is joined to its business for the
 * name and the phone the page paints, and the columns are a list, so an email,
 * a phone, a name or a note on the customer cannot be read here by mistake.
 */
export async function readManagedBooking(
  admin: SupabaseClient,
  token: string,
): Promise<Result<ManagedBooking | null>> {
  if (!isManageTokenFormat(token)) return { ok: true, data: null };

  const row = await query<ManagedRow | null>(
    () =>
      admin
        .from("appointments")
        .select(
          "id, tenant_id, starts_at, ends_at, status, is_test, meeting_method, updated_at, tenants!inner(slug, business_name, business_phone, timezone, booking_meeting_methods)",
        )
        .eq("manage_token", token)
        .is("deleted_at", null)
        .maybeSingle<ManagedRow>(),
    "CRM_APPOINTMENT_READ_FAILED",
  );
  if (!row.ok) return row;
  if (!row.data || !row.data.tenants) return { ok: true, data: null };

  const cutoffHours = await readManageCutoffHours(admin);
  const methods = meetingMethodsFrom(row.data.tenants.booking_meeting_methods);
  const stored = row.data.meeting_method as { id?: unknown } | null;
  const meeting = stored && typeof stored.id === "string"
    ? (methods.find((method) => method.id === stored.id) ??
      ({ id: stored.id, label: "As arranged", details: "" } as MeetingMethod))
    : null;

  return {
    ok: true,
    data: {
      appointmentId: row.data.id,
      tenantId: row.data.tenant_id,
      slug: row.data.tenants.slug,
      businessName: row.data.tenants.business_name,
      businessPhone: row.data.tenants.business_phone,
      timeZone: row.data.tenants.timezone || "UTC",
      startsAt: row.data.starts_at,
      endsAt: row.data.ends_at,
      status: row.data.status,
      isTest: row.data.is_test,
      meeting,
      updatedAt: row.data.updated_at,
      cutoffHours,
      state: manageStateFor({
        status: row.data.status,
        startsAt: row.data.starts_at,
        now: new Date(),
        cutoffHours,
      }),
    },
  };
}

/** The setting is data, so a missing or broken value falls back to 12 hours. */
export async function readManageCutoffHours(admin: SupabaseClient): Promise<number> {
  const row = await admin
    .from("system_settings")
    .select("value")
    .eq("key", "booking_manage_cutoff_hours")
    .maybeSingle<{ value: string }>();
  if (row.error || !row.data) return manageCutoffHours(null);
  return manageCutoffHours(row.data.value);
}

/**
 * The booking the token names, and only that one. A caller that passes the
 * booking it already read and a state other than `cancellable` is refused
 * here, because a page left open through the cutoff must not still write.
 */
async function lockBooking(
  admin: SupabaseClient,
  token: string,
): Promise<Result<ManagedBooking | null>> {
  const booking = await readManagedBooking(admin, token);
  if (!booking.ok) return booking;
  if (!booking.data) return { ok: true, data: null };
  if (booking.data.state !== "cancellable") {
    return { ok: true, data: null };
  }
  return booking;
}

export type ManageAction =
  | { ok: true; booking: ManagedBooking | null; reason: null }
  | { ok: false; reason: "taken" | "closed" | "failed"; message?: string };

/**
 * The same write the calendar's cancel makes: the existing cancelled status
 * and the updated time. The slot frees at once, because every capacity count
 * leaves a cancelled row out, so the free slots the booking page paints show
 * it open again.
 */
export async function cancelManagedBooking(
  admin: SupabaseClient,
  token: string,
): Promise<ManageAction> {
  const locked = await lockBooking(admin, token);
  if (!locked.ok) return { ok: false, reason: "failed", message: locked.error.message };
  if (!locked.data) return { ok: true, booking: null, reason: null };

  const booking = locked.data;
  const written = await query<{ id: string }>(
    () =>
      admin
        .from("appointments")
        .update({ status: "cancelled", updated_at: new Date().toISOString() })
        .eq("tenant_id", booking.tenantId)
        .eq("id", booking.appointmentId)
        .in("status", ["booked", "confirmed"])
        .select("id")
        .maybeSingle<{ id: string }>(),
    "CRM_APPOINTMENT_UPDATE_FAILED",
  );
  if (!written.ok) return { ok: false, reason: "failed", message: written.error.message };
  if (!written.data) return { ok: true, booking: null, reason: null };

  await recordManageAudit(admin, booking, "appointment.cancelled", {});
  await notifyBusiness(admin, booking, "cancelled");
  await fireVisitReminderRescheduled({
    tenantId: booking.tenantId,
    appointmentId: booking.appointmentId,
  });

  const after = await readManagedBooking(admin, token);
  return { ok: true, booking: after.ok ? after.data : null, reason: null };
}

/**
 * A move keeps the appointment and its token. The database function holds the
 * tenant's own limits under the same locks a new booking takes, and it leaves
 * this appointment out of its own count, so a small time change is never
 * refused by the booking it is moving.
 */
export async function moveManagedBooking(
  admin: SupabaseClient,
  token: string,
  startsAt: string,
  endsAt: string,
): Promise<ManageAction> {
  const locked = await lockBooking(admin, token);
  if (!locked.ok) return { ok: false, reason: "failed", message: locked.error.message };
  if (!locked.data) return { ok: true, booking: null, reason: null };

  const booking = locked.data;
  const moved = await query<null>(
    async () => {
      const { error } = await admin.rpc("move_capacity_booking", {
        p_appointment_id: booking.appointmentId,
        p_tenant_id: booking.tenantId,
        p_starts_at: startsAt,
        p_ends_at: endsAt,
      });
      return { data: null, error };
    },
    "CRM_APPOINTMENT_UPDATE_FAILED",
  );
  if (!moved.ok) {
    const detail = JSON.stringify(moved.error.detail ?? {});
    if (
      detail.includes("CRM_BOOKING_SLOT_TAKEN") ||
      detail.includes("CRM_BOOKING_CAPACITY") ||
      detail.includes("CRM_BOOKING_RULE_VIOLATION")
    ) {
      return { ok: false, reason: "taken" };
    }
    return { ok: false, reason: "failed", message: moved.error.message };
  }

  await recordManageAudit(admin, booking, "appointment.moved", {
    from: booking.startsAt,
    to: startsAt,
  });
  await notifyBusiness(admin, booking, "moved", startsAt);
  await fireVisitReminderRescheduled({
    tenantId: booking.tenantId,
    appointmentId: booking.appointmentId,
  });

  const after = await readManagedBooking(admin, token);
  return { ok: true, booking: after.ok ? after.data : null, reason: null };
}

/**
 * The row the calendar's cancel writes. The actor is the system, because the
 * customer has no login, and the detail says the change came from the link.
 */
async function recordManageAudit(
  admin: SupabaseClient,
  booking: ManagedBooking,
  action: string,
  detail: Record<string, unknown>,
): Promise<void> {
  const written = await query<null>(async () => {
    const { error } = await admin.rpc("audit_log_insert", {
      p_tenant_id: booking.tenantId,
      p_actor_id: null,
      p_actor_role: "customer",
      p_action: action,
      p_target_type: "appointment",
      p_target_id: booking.appointmentId,
      p_detail: { by: "customer_link", ...detail },
    });
    return { data: null, error };
  });
  if (!written.ok) {
    await logHealthEvent(admin, written.error, { tenantId: booking.tenantId, module: "booking" });
  }
}

/**
 * One mail to the business, through the same path a reply uses. A send that
 * fails is recorded and never undoes the change: the customer's page already
 * has the new truth, and the business can see it in the calendar.
 */
async function notifyBusiness(
  admin: SupabaseClient,
  booking: ManagedBooking,
  change: "cancelled" | "moved",
  newStart?: string,
): Promise<void> {
  const tenant = await admin
    .from("tenants")
    .select("notify_email")
    .eq("id", booking.tenantId)
    .maybeSingle<{ notify_email: string | null }>();
  const to = tenant.data?.notify_email?.trim() ?? "";
  if (tenant.error || to === "") return;

  const from = platformFromAddress();
  if (!from) {
    await logHealthEvent(
      admin,
      new AppError("CRM_MAIL_SEND_FAILED", {
        detail: { stage: "manage-notify", reason: "sender_not_set", appointmentId: booking.appointmentId },
      }),
      { tenantId: booking.tenantId, module: "mail" },
    );
    return;
  }

  const when = new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: booking.timeZone,
  });
  const subject = change === "cancelled" ? "A customer cancelled a booking" : "A customer moved a booking";
  const body =
    change === "cancelled"
      ? `A customer cancelled a booking from their own link.\n\nThe booking was ${when.format(new Date(booking.startsAt))}. The slot is free again, and the customer's page shows the booking as cancelled.\n`
      : `A customer moved a booking from their own link.\n\nWas: ${when.format(new Date(booking.startsAt))}\nNow: ${when.format(new Date(newStart ?? booking.startsAt))}\n\nThe booking keeps the same customer and the same link.\n`;

  const sent = await sendMail(admin, {
    tenantId: booking.tenantId,
    reason: "forward",
    messageKey: `manage:${change}:${booking.appointmentId}:${booking.updatedAt}`,
    draft: {
      from: { address: from },
      to: [to],
      subject,
      text: body,
    },
  });
  if (!sent.ok) {
    await logHealthEvent(
      admin,
      new AppError("CRM_MAIL_SEND_FAILED", {
        detail: {
          stage: "manage-notify",
          change,
          reason: sent.reason,
          send: sent.message,
          appointmentId: booking.appointmentId,
        },
      }),
      { tenantId: booking.tenantId, module: "mail" },
    );
  }
}
