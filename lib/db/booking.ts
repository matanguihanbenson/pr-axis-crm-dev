import "server-only";

import { dateInZone, isBookingOpen, type BookingCounts, type MeetingMethod } from "@/lib/booking";
import { BOOKING_LINK_INACTIVE } from "@/lib/booking-link";
import { AppError } from "@/lib/errors";
import { logHealthEvent } from "@/lib/errors/log";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { createLead } from "./contacts";
import { readFeatureEnabled } from "./module-features";
import { query, type Result } from "./result";

export type PublicBookingTenant = {
  id: string;
  slug: string;
  status: string;
  business_name: string;
  logo_url: string | null;
  timezone: string;
  business_hours: Record<string, unknown> | null;
  booking_slot_minutes: number | null;
  booking_max_per_hour: number | null;
  booking_max_per_day: number | null;
  booking_window_start: string | null;
  booking_window_end: string | null;
  booking_meeting_methods: unknown;
  booking_intro: string;
  booking_availability: unknown;
  booking_buffer_minutes: number;
  booking_min_notice_minutes: number;
  booking_days_off: unknown;
  business_phone: string | null;
  currency_code: string | null;
  booking_link_active: boolean;
};

export type PublicBookingLink =
  | { state: "ok"; tenant: PublicBookingTenant }
  | { state: "inactive" }
  | { state: "unavailable" };

export type PublicBookingService = {
  id: string;
  name: string;
  priceCents: number;
};

const PUBLIC_BOOKING_SELECT =
  "id, slug, status, business_name, logo_url, business_phone, timezone, currency_code, business_hours, booking_slot_minutes, booking_max_per_hour, booking_max_per_day, booking_window_start, booking_window_end, booking_meeting_methods, booking_intro, booking_availability, booking_buffer_minutes, booking_min_notice_minutes, booking_days_off, booking_link_active";

/**
 * The booking page is public, so only the columns it paints are read, and the
 * service role is used because an anonymous visitor has no tenant session.
 * The long token and the older slug both resolve here; the token column is
 * never returned to the page.
 */
export async function resolvePublicBookingLink(
  param: string,
): Promise<Result<PublicBookingLink>> {
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: new AppError("CRM_CONFIG_MISSING") };

  const key = param.trim();
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(key)) return { ok: true, data: { state: "unavailable" } };

  let tenant = await query<PublicBookingTenant | null>(
    () =>
      admin
        .from("tenants")
        .select(PUBLIC_BOOKING_SELECT)
        .eq("booking_token", key)
        .is("deleted_at", null)
        .maybeSingle<PublicBookingTenant>(),
    "CRM_TENANT_NOT_FOUND",
  );
  if (!tenant.ok) return tenant;
  if (!tenant.data) {
    tenant = await query<PublicBookingTenant | null>(
      () =>
        admin
          .from("tenants")
          .select(PUBLIC_BOOKING_SELECT)
          .eq("slug", key)
          .is("deleted_at", null)
          .maybeSingle<PublicBookingTenant>(),
      "CRM_TENANT_NOT_FOUND",
    );
    if (!tenant.ok) return tenant;
  }
  if (!tenant.data) return { ok: true, data: { state: "unavailable" } };
  if (!isBookingOpen(tenant.data)) return { ok: true, data: { state: "unavailable" } };

  if (!(await readFeatureEnabled(admin, tenant.data.id, "booking_page", "booking_form"))) {
    return { ok: true, data: { state: "unavailable" } };
  }
  if (tenant.data.booking_link_active === false) {
    return { ok: true, data: { state: "inactive" } };
  }
  return { ok: true, data: { state: "ok", tenant: tenant.data } };
}

/** Kept for the booking callers that only need the tenant or a closed answer. */
export async function getPublicBookingTenant(
  slug: string,
): Promise<Result<PublicBookingTenant | null>> {
  const resolved = await resolvePublicBookingLink(slug);
  if (!resolved.ok) return resolved;
  return {
    ok: true,
    data: resolved.data.state === "ok" ? resolved.data.tenant : null,
  };
}

/** The only services the public page paints: active rows for this business. */
export async function listPublicBookingServices(
  tenantId: string,
): Promise<Result<PublicBookingService[]>> {
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: new AppError("CRM_CONFIG_MISSING") };

  const result = await query<Array<{ id: string; name: string; price_cents: number }>>(
    () =>
      admin
        .from("services")
        .select("id, name, price_cents")
        .eq("tenant_id", tenantId)
        .eq("is_active", true)
        .order("name")
        .order("id"),
    "CRM_BOOKING_SAVE_FAILED",
  );
  if (!result.ok) return result;
  return {
    ok: true,
    data: result.data.map((row) => ({ id: row.id, name: row.name, priceCents: row.price_cents })),
  };
}

/**
 * The read window the public page and the booking action both use: two days
 * back so a date-only booking just past midnight still counts, and seventeen
 * forward so every day the builder paints is covered. A month is read on its
 * own instead, with a day of slack on either side for zone offsets.
 */
export async function listBookingCounts(
  tenantId: string,
  timeZone: string,
  month?: string,
): Promise<Result<BookingCounts>> {
  if (month) {
    const DAY = 24 * 60 * 60_000;
    const first = new Date(`${month}-01T00:00:00Z`);
    const next = new Date(first);
    next.setUTCMonth(next.getUTCMonth() + 1);
    return listActiveBookings(
      tenantId,
      new Date(first.getTime() - DAY).toISOString(),
      new Date(next.getTime() + DAY).toISOString(),
      `${month}-01`,
      new Date(next.getTime() - DAY).toISOString().slice(0, 10),
    );
  }

  const now = Date.now();
  const from = new Date(now - 2 * 24 * 60 * 60_000);
  const to = new Date(now + 17 * 24 * 60 * 60_000);
  return listActiveBookings(
    tenantId,
    from.toISOString(),
    to.toISOString(),
    dateInZone(from, timeZone),
    dateInZone(to, timeZone),
  );
}

/**
 * The live bookings that hold a slot or count toward a limit. Test bookings and
 * a booking that is cancelled, completed, a no-show or deleted count for
 * nothing. The predicate is the one create_capacity_booking counts.
 */
export async function listActiveBookings(
  tenantId: string,
  from: string,
  to: string,
  fromDate: string,
  toDate: string,
): Promise<Result<BookingCounts>> {
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: new AppError("CRM_CONFIG_MISSING") };

  const timed = await query<Array<{ starts_at: string | null; ends_at: string | null }>>(
    () =>
      admin
        .from("appointments")
        .select("starts_at, ends_at")
        .eq("tenant_id", tenantId)
        .eq("is_test", false)
        .is("deleted_at", null)
        .in("status", ["booked", "confirmed"])
        .not("starts_at", "is", null)
        .gte("starts_at", from)
        .lte("starts_at", to),
    "CRM_BOOKING_SAVE_FAILED",
  );
  if (!timed.ok) return timed;

  const dated = await query<Array<{ booking_date: string | null }>>(
    () =>
      admin
        .from("appointments")
        .select("booking_date")
        .eq("tenant_id", tenantId)
        .eq("is_test", false)
        .is("deleted_at", null)
        .in("status", ["booked", "confirmed"])
        .is("starts_at", null)
        .gte("booking_date", fromDate)
        .lte("booking_date", toDate),
    "CRM_BOOKING_SAVE_FAILED",
  );
  if (!dated.ok) return dated;

  const timedRows = timed.data.filter(
    (row): row is { starts_at: string; ends_at: string | null } => typeof row.starts_at === "string",
  );
  return {
    ok: true,
    data: {
      starts: timedRows.map((row) => row.starts_at),
      ends: timedRows.map((row) => row.ends_at),
      dates: dated.data
        .map((row) => row.booking_date)
        .filter((value): value is string => typeof value === "string"),
    },
  };
}

export type NewBooking = {
  tenantId: string;
  name: string;
  phone: string;
  email: string;
  startsAt: string | null;
  bookingDate: string | null;
  slotMinutes: number;
  isTest: boolean;
  meetingMethod: MeetingMethod | null;
  token?: string | null;
  notes?: string | null;
  serviceId?: string | null;
};

/**
 * Find the lead by phone or email through the one writer, create one if this
 * is a new person, then book. The appointment insert and both capacity counts
 * are one database function, so the last-seat race produces one booking and
 * one refusal.
 */
export async function createPublicBooking(
  input: NewBooking,
): Promise<Result<{ contactId: string | null; appointmentId: string; manageToken: string | null }>> {
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: new AppError("CRM_CONFIG_MISSING") };

  // Both current callers gate before this point; repeating the gate here keeps
  // a future caller from writing a booking for a closed or switched-off page.
  const tenant = await query<{ status: string; booking_link_active: boolean } | null>(
    () =>
      admin
        .from("tenants")
        .select("status, booking_link_active")
        .eq("id", input.tenantId)
        .is("deleted_at", null)
        .maybeSingle<{ status: string; booking_link_active: boolean }>(),
    "CRM_BOOKING_SAVE_FAILED",
  );
  if (!tenant.ok) return tenant;
  if (
    !tenant.data ||
    !isBookingOpen(tenant.data) ||
    !(await readFeatureEnabled(admin, input.tenantId, "booking_page", "booking_form"))
  ) {
    return {
      ok: false,
      error: new AppError("CRM_BOOKING_SAVE_FAILED", { detail: { reason: "unavailable" } }),
    };
  }
  if (tenant.data.booking_link_active === false) {
    return {
      ok: false,
      error: new AppError("CRM_BOOKING_SAVE_FAILED", {
        detail: { reason: "inactive", message: BOOKING_LINK_INACTIVE },
      }),
    };
  }

  let serviceName: string | null = null;
  if (input.serviceId) {
    const service = await query<{ name: string } | null>(
      () =>
        admin
          .from("services")
          .select("name")
          .eq("id", input.serviceId)
          .eq("tenant_id", input.tenantId)
          .eq("is_active", true)
          .maybeSingle<{ name: string }>(),
      "CRM_BOOKING_SAVE_FAILED",
    );
    if (!service.ok) return service;
    if (!service.data) {
      return {
        ok: false,
        error: new AppError("CRM_BOOKING_SAVE_FAILED", {
          detail: { reason: "service_unavailable" },
        }),
      };
    }
    serviceName = service.data.name;
  }

  let contactId: string | null = null;
  if (!input.isTest) {
    const phone = input.phone.trim();
    const email = input.email.trim().toLowerCase();
    const lead = await createLead(admin, input.tenantId, {
      name: input.name.trim(),
      phone,
      email,
      source: "booking",
    });
    if (!lead.ok) return lead;
    contactId = lead.data.created ? lead.data.contact.id : lead.data.duplicate.id;
  }

  const slotMinutes = input.slotMinutes > 0 ? input.slotMinutes : 30;
  const endsAt = input.startsAt
    ? new Date(new Date(input.startsAt).getTime() + slotMinutes * 60_000).toISOString()
    : null;
  const appointment = await query<string>(
    () =>
      admin.rpc("create_capacity_booking", {
        p_tenant_id: input.tenantId,
        p_contact_id: contactId,
        p_title: serviceName ?? `Booking: ${input.name.trim()}`,
        p_starts_at: input.startsAt ?? null,
        p_ends_at: endsAt,
        p_booking_date: input.bookingDate ?? null,
        p_is_test: input.isTest,
        p_visitor_token: input.token ?? null,
        p_meeting_method: input.meetingMethod,
        p_notes: input.notes ?? null,
        p_service_id: input.serviceId ?? null,
      }),
    "CRM_BOOKING_SAVE_FAILED",
  );
  if (!appointment.ok) {
    const thrown = String(appointment.error.detail.thrown ?? "");
    if (thrown.includes("CRM_SERVICE_NOT_OFFERED")) {
      return {
        ok: false,
        error: new AppError("CRM_BOOKING_SAVE_FAILED", {
          detail: { reason: "service_unavailable" },
        }),
      };
    }
    if (
      thrown.includes("CRM_BOOKING_SLOT_TAKEN") ||
      thrown.includes("CRM_BOOKING_RULE_VIOLATION")
    ) {
      return {
        ok: false,
        error: new AppError("CRM_BOOKING_SAVE_FAILED", { detail: { reason: "slot_taken" } }),
      };
    }
    if (thrown.includes("CRM_BOOKING_CAPACITY_HOUR")) {
      return {
        ok: false,
        error: new AppError("CRM_BOOKING_SAVE_FAILED", { detail: { reason: "hour_full" } }),
      };
    }
    if (thrown.includes("CRM_BOOKING_HOLD_REQUIRED")) {
      return {
        ok: false,
        error: new AppError("CRM_BOOKING_SAVE_FAILED", { detail: { reason: "hold_required" } }),
      };
    }
    if (thrown.includes("CRM_BOOKING_CAPACITY_DAY")) {
      return {
        ok: false,
        error: new AppError("CRM_BOOKING_SAVE_FAILED", { detail: { reason: "day_full" } }),
      };
    }
    return appointment;
  }

  if (contactId) {
    // The appointment is the booking, so the lead is flagged only once it exists:
    // a refused slot must not leave the contact marked as booked.
    const flagged = await query<null>(async () => {
      const { error } = await admin
        .from("contacts")
        .update({ booked: true, last_activity_at: new Date().toISOString() })
        .eq("id", contactId)
        .eq("tenant_id", input.tenantId);
      return { data: null, error };
    }, "CRM_BOOKING_SAVE_FAILED");
    if (!flagged.ok) {
      // The booking is committed, so a failed flag must not fail the visitor; the
      // health view records it instead.
      await logHealthEvent(admin, flagged.error, { tenantId: input.tenantId });
    }
  }

  // The customer's own link is the token the database minted for this row. A
  // failed read leaves the booking in place and only costs the link, so it is
  // logged and never fails the visitor.
  const minted = await query<{ manage_token: string } | null>(
    () =>
      admin
        .from("appointments")
        .select("manage_token")
        .eq("id", appointment.data)
        .eq("tenant_id", input.tenantId)
        .maybeSingle<{ manage_token: string }>(),
    "CRM_BOOKING_SAVE_FAILED",
  );
  if (!minted.ok) {
    await logHealthEvent(admin, minted.error, { tenantId: input.tenantId });
  }

  return {
    ok: true,
    data: {
      contactId,
      appointmentId: appointment.data,
      manageToken: minted.ok ? (minted.data?.manage_token ?? null) : null,
    },
  };
}
