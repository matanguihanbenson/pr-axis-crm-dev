import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  DELETED_RECORD_LABEL,
  DELETED_RECORD_TYPES,
  type DeletedRecord,
  type DeletedRecordType,
} from "@/lib/deleted-records";
import { AppError } from "@/lib/errors";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { mapSqlAuditFailure } from "./audit";
import { query, type Result } from "./result";

export type { DeletedRecord, DeletedRecordType };
export { DELETED_RECORD_LABEL, DELETED_RECORD_TYPES };

function recordName(recordType: DeletedRecordType, row: Record<string, unknown>): string {
  if (recordType === "note") return noteName(String(row.body ?? ""));
  if (recordType === "form_submission") {
    const payload = row.payload;
    return submissionName(
      payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {},
    );
  }
  return String(row.name ?? row.title ?? "Record");
}

// A note has no title, so its body is the name, cut to keep the row readable.
function noteName(body: string): string {
  const line = body.replace(/\s+/g, " ").trim();
  return line.length > 80 ? `${line.slice(0, 77)}...` : line;
}

function submissionName(payload: Record<string, unknown>): string {
  for (const key of ["name", "full_name", "fullName", "email", "phone"]) {
    const value = payload[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return "Form submission";
}

export async function listDeletedTenantRecords(
  tenantId: string,
): Promise<Result<DeletedRecord[]>> {
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: new AppError("CRM_CONFIG_MISSING") };

  const [contacts, notes, appointments, forms, submissions] = await Promise.all([
    query<Array<{ id: string; name: string; deleted_at: string }>>(
      () =>
        admin
          .from("contacts")
          .select("id, name, deleted_at")
          .eq("tenant_id", tenantId)
          .not("deleted_at", "is", null),
      "CRM_VALIDATION_FAILED",
    ),
    query<Array<{ id: string; body: string; deleted_at: string }>>(
      () =>
        admin
          .from("tenant_notes")
          .select("id, body, deleted_at")
          .eq("tenant_id", tenantId)
          .not("deleted_at", "is", null),
      "CRM_VALIDATION_FAILED",
    ),
    query<Array<{ id: string; title: string; deleted_at: string }>>(
      () =>
        admin
          .from("appointments")
          .select("id, title, deleted_at")
          .eq("tenant_id", tenantId)
          .not("deleted_at", "is", null),
      "CRM_VALIDATION_FAILED",
    ),
    query<Array<{ id: string; name: string; deleted_at: string }>>(
      () =>
        admin
          .from("forms")
          .select("id, name, deleted_at")
          .eq("tenant_id", tenantId)
          .not("deleted_at", "is", null),
      "CRM_VALIDATION_FAILED",
    ),
    query<Array<{ id: string; payload: Record<string, unknown>; deleted_at: string }>>(
      () =>
        admin
          .from("form_submissions")
          .select("id, payload, deleted_at")
          .eq("tenant_id", tenantId)
          .not("deleted_at", "is", null),
      "CRM_VALIDATION_FAILED",
    ),
  ]);

  if (!contacts.ok) return contacts;
  if (!notes.ok) return notes;
  if (!appointments.ok) return appointments;
  if (!forms.ok) return forms;
  if (!submissions.ok) return submissions;

  const records: DeletedRecord[] = [
    ...contacts.data.map((row) => ({
      recordType: "contact" as const,
      recordId: row.id,
      name: row.name,
      deletedAt: row.deleted_at,
      deletedBy: null,
    })),
    ...notes.data.map((row) => ({
      recordType: "note" as const,
      recordId: row.id,
      name: noteName(row.body),
      deletedAt: row.deleted_at,
      deletedBy: null,
    })),
    ...appointments.data.map((row) => ({
      recordType: "appointment" as const,
      recordId: row.id,
      name: row.title,
      deletedAt: row.deleted_at,
      deletedBy: null,
    })),
    ...forms.data.map((row) => ({
      recordType: "form" as const,
      recordId: row.id,
      name: row.name,
      deletedAt: row.deleted_at,
      deletedBy: null,
    })),
    ...submissions.data.map((row) => ({
      recordType: "form_submission" as const,
      recordId: row.id,
      name: submissionName(row.payload ?? {}),
      deletedAt: row.deleted_at,
      deletedBy: null,
    })),
  ];

  if (records.length === 0) return { ok: true, data: [] };

  // Who deleted it comes from the audit trail, the only place an actor is
  // recorded. A record deleted without an audit row keeps a null actor.
  const ids = records.map((record) => record.recordId);
  const audit = await query<Array<{ target_id: string; actor_id: string; created_at: string }>>(
    () =>
      admin
        .from("audit_log")
        .select("target_id, actor_id, created_at")
        .eq("tenant_id", tenantId)
        .in("target_id", ids)
        .ilike("action", "%deleted%")
        .order("created_at", { ascending: false }),
    "CRM_VALIDATION_FAILED",
  );

  if (audit.ok && audit.data.length > 0) {
    const actorIds = [...new Set(audit.data.map((row) => row.actor_id))];
    const actors = await query<Array<{ id: string; email: string; full_name: string | null }>>(
      () => admin.from("profiles").select("id, email, full_name").in("id", actorIds),
      "CRM_VALIDATION_FAILED",
    );
    const actorName = new Map(
      (actors.ok ? actors.data : []).map((row) => [row.id, row.full_name ?? row.email]),
    );

    const latest = new Map<string, string>();
    for (const row of audit.data) {
      if (!latest.has(row.target_id)) latest.set(row.target_id, row.actor_id);
    }
    for (const record of records) {
      const actorId = latest.get(record.recordId);
      record.deletedBy = actorId ? (actorName.get(actorId) ?? null) : null;
    }
  }

  records.sort((a, b) => new Date(b.deletedAt).getTime() - new Date(a.deletedAt).getTime());
  return { ok: true, data: records };
}

export async function restoreDeletedTenantRecord(
  supabase: SupabaseClient,
  tenantId: string,
  recordType: DeletedRecordType,
  recordId: string,
): Promise<Result<{ name: string }>> {
  const restored = await query<Record<string, unknown> | null>(
    () =>
      supabase.rpc("restore_tenant_record", {
        p_tenant_id: tenantId,
        p_record_type: recordType,
        p_record_id: recordId,
      }),
    "CRM_DELETED_RECORD_NOT_FOUND",
  );
  if (!restored.ok) return mapSqlAuditFailure(restored, tenantId);
  if (!restored.data) {
    return { ok: false, error: new AppError("CRM_DELETED_RECORD_NOT_FOUND") };
  }

  return {
    ok: true,
    data: { name: recordName(recordType, restored.data) },
  };
}
