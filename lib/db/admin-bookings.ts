import "server-only";

import type { Appointment } from "./types";
import { AppError } from "@/lib/errors";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { query, type Result } from "./result";

/**
 * Appointments have no admin RLS policy, and the admin health view is not
 * allowed to read a client's business rows through one. This reader is
 * service-role and is called only from an admin page that has already checked
 * the admin session and taken the tenant id from its route. Contact names are
 * not read here: the stored title already names who booked.
 */
export async function listTenantWeekAppointments(
  tenantId: string,
  range: { from: string; to: string },
): Promise<Result<Appointment[]>> {
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: new AppError("CRM_CONFIG_MISSING") };

  return query<Appointment[]>(
    () =>
      admin
        .from("appointments")
        .select("*")
        .eq("tenant_id", tenantId)
        .is("deleted_at", null)
        .gte("starts_at", range.from)
        .lte("starts_at", range.to)
        .order("starts_at", { ascending: true })
        .order("booking_date", { ascending: true }),
    "CRM_APPOINTMENT_READ_FAILED",
  );
}
