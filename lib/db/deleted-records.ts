import "server-only";

import {
  DELETED_RECORD_LABEL,
  DELETED_RECORD_TYPES,
  type DeletedRecordType,
} from "@/lib/deleted-records";
import { AppError } from "@/lib/errors";
import { getAdminSupabase } from "@/lib/supabase/admin";
import type { Result } from "./result";

export type { DeletedRecordType };
export { DELETED_RECORD_LABEL, DELETED_RECORD_TYPES };

export type DeletedRecordCounts = {
  total: number;
  byType: Record<DeletedRecordType, number>;
};

const TABLE: Record<DeletedRecordType, string> = {
  contact: "contacts",
  note: "tenant_notes",
  appointment: "appointments",
  form: "forms",
  form_submission: "form_submissions",
};

/**
 * D-312. "What was deleted, by whom and when" is the audit fact a support call
 * needs. The name, the note text and the appointment title are the client's
 * content, so this reader counts rows and never selects one.
 */
export async function listDeletedTenantRecordCounts(
  tenantId: string,
): Promise<Result<DeletedRecordCounts>> {
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: new AppError("CRM_CONFIG_MISSING") };

  const counts = await Promise.all(
    DELETED_RECORD_TYPES.map((recordType) =>
      admin
        .from(TABLE[recordType])
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tenantId)
        .not("deleted_at", "is", null),
    ),
  );

  const failed = counts.find((row) => row.error);
  if (failed?.error) {
    return {
      ok: false,
      error: new AppError("CRM_VALIDATION_FAILED", {
        detail: { message: failed.error.message },
      }),
    };
  }

  const byType = Object.fromEntries(
    DELETED_RECORD_TYPES.map((recordType, index) => [recordType, counts[index]?.count ?? 0]),
  ) as Record<DeletedRecordType, number>;

  return {
    ok: true,
    data: {
      total: DELETED_RECORD_TYPES.reduce((sum, type) => sum + byType[type], 0),
      byType,
    },
  };
}
