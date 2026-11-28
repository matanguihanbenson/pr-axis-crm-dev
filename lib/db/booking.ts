import "server-only";

import { AppError } from "@/lib/errors";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { query, type Result } from "./result";

export type PublicBookingTenant = {
  id: string;
  slug: string;
  business_name: string;
  logo_url: string | null;
  timezone: string;
  business_hours: Record<string, unknown> | null;
};

/**
 * The booking page is public, so only the columns it paints are read, and the
 * service role is used because an anonymous visitor has no tenant session.
 */
export async function getPublicBookingTenant(
  slug: string,
): Promise<Result<PublicBookingTenant | null>> {
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: new AppError("CRM_CONFIG_MISSING") };

  return query<PublicBookingTenant | null>(
    () =>
      admin
        .from("tenants")
        .select("id, slug, business_name, logo_url, timezone, business_hours")
        .eq("slug", slug)
        .neq("status", "offboarded")
        .is("deleted_at", null)
        .maybeSingle<PublicBookingTenant>(),
    "CRM_TENANT_NOT_FOUND",
  );
}

export async function listRealBookingStarts(
  tenantId: string,
  from: string,
  to: string,
): Promise<Result<string[]>> {
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: new AppError("CRM_CONFIG_MISSING") };

  const rows = await query<Array<{ starts_at: string }>>(
    () =>
      admin
        .from("appointments")
        .select("starts_at")
        .eq("tenant_id", tenantId)
        .eq("is_test", false)
        .in("status", ["booked", "confirmed"])
        .gte("starts_at", from)
        .lte("starts_at", to)
        .order("starts_at", { ascending: true }),
    "CRM_VALIDATION_FAILED",
  );
  if (!rows.ok) return rows;
  return { ok: true, data: rows.data.map((row) => row.starts_at) };
}

/**
 * One exact match per column. A single ".or()" string built from the booking
 * form would have to escape PostgREST syntax, and an unescaped comma or period
 * in a phone number or email changes the filter.
 */
async function findContactId(
  admin: NonNullable<ReturnType<typeof getAdminSupabase>>,
  tenantId: string,
  column: "phone" | "email",
  value: string,
): Promise<Result<string | null>> {
  const found = await query<{ id: string } | null>(
    () =>
      admin
        .from("contacts")
        .select("id")
        .eq("tenant_id", tenantId)
        .eq(column, value)
        .is("deleted_at", null)
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle<{ id: string }>(),
    "CRM_VALIDATION_FAILED",
  );
  if (!found.ok) return found;
  return { ok: true, data: found.data?.id ?? null };
}

export type NewBooking = {
  tenantId: string;
  name: string;
  phone: string;
  email: string;
  startsAt: string;
  timeZone: string;
  isTest: boolean;
};

/**
 * Find the lead by phone or email, create one if this is a new person, then
 * book. A test booking writes the appointment and the contact exactly like a
 * real one, flagged so the automation and reports can ignore it.
 */
export async function createPublicBooking(
  input: NewBooking,
): Promise<Result<{ contactId: string; appointmentId: string }>> {
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: new AppError("CRM_CONFIG_MISSING") };

  const phone = input.phone.trim();
  const email = input.email.trim().toLowerCase();

  const byPhone = await findContactId(admin, input.tenantId, "phone", phone);
  if (!byPhone.ok) return byPhone;

  let contactId = byPhone.data;
  if (!contactId && email) {
    const byEmail = await findContactId(admin, input.tenantId, "email", email);
    if (!byEmail.ok) return byEmail;
    contactId = byEmail.data;
  }

  if (!contactId) {
    const created = await query<{ id: string }>(
      () =>
        admin
          .from("contacts")
          .insert({
            tenant_id: input.tenantId,
            name: input.name.trim(),
            phone,
            email,
            source: "form",
            stage: "New",
            booked: true,
            last_activity_at: new Date().toISOString(),
          })
          .select("id")
          .single<{ id: string }>(),
      "CRM_VALIDATION_FAILED",
    );
    if (!created.ok) return created;
    contactId = created.data.id;
  } else {
    await query<null>(async () => {
      const { error } = await admin
        .from("contacts")
        .update({ booked: true, last_activity_at: new Date().toISOString() })
        .eq("id", contactId)
        .eq("tenant_id", input.tenantId);
      return { data: null, error };
    }, "CRM_VALIDATION_FAILED");
  }

  const endsAt = new Date(new Date(input.startsAt).getTime() + 30 * 60_000).toISOString();
  const appointment = await query<{ id: string }>(
    () =>
      admin
        .from("appointments")
        .insert({
          tenant_id: input.tenantId,
          contact_id: contactId,
          title: `Booking: ${input.name.trim()}`,
          starts_at: input.startsAt,
          ends_at: endsAt,
          status: "booked",
          is_test: input.isTest,
        })
        .select("id")
        .single<{ id: string }>(),
    "CRM_VALIDATION_FAILED",
  );
  if (!appointment.ok) return appointment;

  return { ok: true, data: { contactId, appointmentId: appointment.data.id } };
}
