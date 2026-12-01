import type { SupabaseClient } from "@supabase/supabase-js";
import type { Appointment, AppointmentStatus, WorkflowRun } from "./types";
import { query, type Result } from "./result";

export type AppointmentListOptions = {
  limit?: number;
  statuses?: AppointmentStatus[];
  newestFirst?: boolean;
};

export async function listAppointments(
  supabase: SupabaseClient,
  tenantId: string,
  range?: { from: string; to: string },
  options: AppointmentListOptions = {},
): Promise<Result<Appointment[]>> {
  return query<Appointment[]>(() => {
    let request = supabase
      .from("appointments")
      .select("*")
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .order("starts_at", { ascending: !options.newestFirst });
    if (range) {
      request = request.gte("starts_at", range.from).lte("starts_at", range.to);
    }
    if (options.statuses?.length) request = request.in("status", options.statuses);
    if (options.limit !== undefined) request = request.limit(options.limit);
    return request;
  });
}

export async function setAppointmentStatus(
  supabase: SupabaseClient,
  tenantId: string,
  appointmentId: string,
  status: AppointmentStatus,
): Promise<Result<Appointment>> {
  return query<Appointment>(() =>
    supabase
      .from("appointments")
      .update({ status, updated_at: new Date().toISOString() })
      .eq("tenant_id", tenantId)
      .eq("id", appointmentId)
      .select("*")
      .single<Appointment>(),
    "CRM_APPOINTMENT_UPDATE_FAILED",
  );
}

export async function listAppointmentsForContact(
  supabase: SupabaseClient,
  tenantId: string,
  contactId: string,
): Promise<Result<Appointment[]>> {
  return query<Appointment[]>(() =>
    supabase
      .from("appointments")
      .select("*")
      .eq("tenant_id", tenantId)
      .eq("contact_id", contactId)
      .is("deleted_at", null)
      .order("starts_at", { ascending: true }),
  );
}

export async function listWorkflowRunsForContact(
  supabase: SupabaseClient,
  tenantId: string,
  contactId: string,
): Promise<Result<WorkflowRun[]>> {
  return query<WorkflowRun[]>(() =>
    supabase
      .from("workflow_runs")
      .select("*")
      .eq("tenant_id", tenantId)
      .eq("contact_id", contactId)
      .order("created_at", { ascending: true }),
  );
}
