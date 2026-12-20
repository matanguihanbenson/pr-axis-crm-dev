import "server-only";

import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  createSignedTenantFileUrl,
  deleteTenantFileObject,
  isFileStorageConfigured,
  putTenantFileObject,
} from "@/lib/file-storage";
import { validateInvoiceFile } from "@/lib/invoice-files";
import { AppError } from "@/lib/errors";
import { RECORD_FILE, type RecordFileTarget } from "@/lib/record-files";
import { planLimitRefusal } from "./limits";
import { profileNames } from "./profile-names";
import { query, type Result } from "./result";

export type RecordFile = {
  id: string;
  name: string;
  sizeBytes: number;
  mimeType: string;
  addedBy: string | null;
  addedByName: string | null;
  createdAt: string;
  addedOn: string;
};

export type RecordFileResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; cause?: AppError };

type FileRow = {
  id: string;
  contact_id: string | null;
  company_id: string | null;
  storage_path: string;
  name: string;
  size_bytes: number | string;
  mime_type: string;
  added_by: string | null;
  created_at: string;
};

const FILE_SELECT =
  "id, contact_id, company_id, storage_path, name, size_bytes, mime_type, added_by, created_at";

function targetColumn(target: RecordFileTarget): "contact_id" | "company_id" {
  return target.kind === "contact" ? "contact_id" : "company_id";
}

function targetWords(target: RecordFileTarget): string {
  return target.kind === "contact" ? "contact" : "company";
}

/**
 * The business reads its own rows under RLS, then the service role reads only
 * the uploader names for the ids already selected here.
 */
export async function listRecordFiles(
  supabase: SupabaseClient,
  tenantId: string,
  target: RecordFileTarget,
): Promise<Result<RecordFile[]>> {
  const result = await query<FileRow[]>(() =>
    supabase
      .from("record_files")
      .select(FILE_SELECT)
      .eq("tenant_id", tenantId)
      .eq(targetColumn(target), target.id)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true }),
  );
  if (!result.ok) return result;

  const rows = result.data ?? [];
  const names = await profileNames(
    rows.map((row) => row.added_by).filter((id): id is string => Boolean(id)),
  );
  return {
    ok: true,
    data: rows.map((row) => ({
      id: row.id,
      name: row.name,
      sizeBytes: Number(row.size_bytes),
      mimeType: row.mime_type,
      addedBy: row.added_by,
      addedByName: row.added_by ? (names.get(row.added_by) ?? null) : null,
      createdAt: row.created_at,
      addedOn: row.created_at.slice(0, 10),
    })),
  };
}

/** The record must belong to this business before a byte is stored. */
async function recordInTenant(
  admin: SupabaseClient,
  tenantId: string,
  target: RecordFileTarget,
): Promise<{ exists: boolean; failed: boolean; message?: string }> {
  const table = target.kind === "contact" ? "contacts" : "companies";
  const found = await admin
    .from(table)
    .select("id")
    .eq("tenant_id", tenantId)
    .eq("id", target.id)
    .maybeSingle();
  return {
    exists: Boolean(found.data),
    failed: Boolean(found.error),
    message: found.error?.message,
  };
}

/**
 * One file at a time. The type and size are checked before any write, then the
 * object is stored and its row is written; a failed row removes the object so a
 * refused upload leaves nothing behind.
 */
export async function addRecordFile(
  admin: SupabaseClient,
  tenantId: string,
  target: RecordFileTarget,
  addedBy: string,
  file: File,
): Promise<RecordFileResult<RecordFile>> {
  const record = await recordInTenant(admin, tenantId, target);
  if (record.failed) {
    return {
      ok: false,
      error: RECORD_FILE.failed,
      cause: new AppError("CRM_DATA_FAILED", {
        detail: { target: targetWords(target), thrown: record.message },
      }),
    };
  }
  if (!record.exists) return { ok: false, error: RECORD_FILE.recordNotFound };

  const check = validateInvoiceFile(file);
  if (!check.ok) return { ok: false, error: check.error };

  const refusal = await planLimitRefusal(admin, tenantId, "files_mb", { bytes: file.size });
  if (refusal) return { ok: false, error: refusal };

  if (!isFileStorageConfigured()) {
    return {
      ok: false,
      error: RECORD_FILE.notConfigured,
      cause: new AppError("CRM_CONFIG_MISSING", {
        detail: { stage: "record-file-upload", storage: "r2", missing: "R2 file storage keys" },
      }),
    };
  }

  const id = randomUUID();
  const stored = await putTenantFileObject({
    tenantId,
    scopeId: target.id,
    fileId: id,
    contentType: check.mimeType,
    body: new Uint8Array(await file.arrayBuffer()),
  });
  if (!stored.ok) {
    if (stored.reason === "not_configured") return { ok: false, error: RECORD_FILE.notConfigured };
    return {
      ok: false,
      error: RECORD_FILE.failed,
      cause: new AppError("CRM_DATA_FAILED", {
        detail: { stage: "record-file-upload", storageReason: stored.reason, status: stored.status ?? null },
      }),
    };
  }

  const inserted = await admin
    .from("record_files")
    .insert({
      id,
      tenant_id: tenantId,
      contact_id: target.kind === "contact" ? target.id : null,
      company_id: target.kind === "company" ? target.id : null,
      storage_path: stored.data.key,
      name: file.name,
      size_bytes: file.size,
      mime_type: check.mimeType,
      added_by: addedBy || null,
    })
    .select(FILE_SELECT)
    .single<FileRow>();
  if (inserted.error || !inserted.data) {
    await deleteTenantFileObject(tenantId, stored.data.key);
    return {
      ok: false,
      error: RECORD_FILE.failed,
      cause: new AppError("CRM_DATA_FAILED", {
        detail: { target: targetWords(target), thrown: inserted.error?.message ?? "no row returned" },
      }),
    };
  }

  const row = inserted.data;
  const names = addedBy ? await profileNames([addedBy]) : new Map<string, string>();
  return {
    ok: true,
    data: {
      id: row.id,
      name: row.name,
      sizeBytes: Number(row.size_bytes),
      mimeType: row.mime_type,
      addedBy: row.added_by,
      addedByName: row.added_by ? (names.get(row.added_by) ?? null) : null,
      createdAt: row.created_at,
      addedOn: row.created_at.slice(0, 10),
    },
  };
}

/** Remove the stored object first, then the row that lists it. */
export async function removeRecordFile(
  admin: SupabaseClient,
  tenantId: string,
  fileId: string,
): Promise<RecordFileResult<{ id: string; target: RecordFileTarget }>> {
  const found = await admin
    .from("record_files")
    .select("id, storage_path, contact_id, company_id")
    .eq("tenant_id", tenantId)
    .eq("id", fileId)
    .maybeSingle();
  if (found.error) {
    return {
      ok: false,
      error: RECORD_FILE.removeFailed,
      cause: new AppError("CRM_DATA_FAILED", { detail: { fileId, thrown: found.error.message } }),
    };
  }
  if (!found.data) return { ok: false, error: RECORD_FILE.fileNotFound };
  const target: RecordFileTarget = found.data.contact_id
    ? { kind: "contact", id: found.data.contact_id }
    : { kind: "company", id: found.data.company_id as string };

  const removedObject = await deleteTenantFileObject(tenantId, found.data.storage_path);
  if (!removedObject.ok) {
    if (removedObject.reason === "not_configured") {
      return { ok: false, error: RECORD_FILE.notConfigured };
    }
    return {
      ok: false,
      error: removedObject.reason === "invalid_key" ? RECORD_FILE.fileNotFound : RECORD_FILE.removeFailed,
      cause:
        removedObject.reason === "invalid_key"
          ? undefined
          : new AppError("CRM_DATA_FAILED", {
              detail: {
                stage: "record-file-delete",
                fileId,
                storageReason: removedObject.reason,
                status: removedObject.status ?? null,
              },
            }),
    };
  }

  const removedRow = await admin
    .from("record_files")
    .delete()
    .eq("tenant_id", tenantId)
    .eq("id", fileId);
  if (removedRow.error) {
    return {
      ok: false,
      error: RECORD_FILE.removeFailed,
      cause: new AppError("CRM_DATA_FAILED", {
        detail: { fileId, thrown: removedRow.error.message },
      }),
    };
  }
  return { ok: true, data: { id: fileId, target } };
}

/**
 * The signed-in business checks the row and the record it belongs to, then R2
 * signs one five-minute link. A foreign id reads as no file.
 */
export async function createRecordFileLink(
  supabase: SupabaseClient,
  tenantId: string,
  fileId: string,
): Promise<RecordFileResult<{ url: string; name: string } | null>> {
  const found = await query<FileRow | null>(() =>
    supabase
      .from("record_files")
      .select(FILE_SELECT)
      .eq("tenant_id", tenantId)
      .eq("id", fileId)
      .maybeSingle(),
  );
  if (!found.ok) return { ok: false, error: RECORD_FILE.failed, cause: found.error };
  const row = found.data;
  if (!row) return { ok: true, data: null };

  const target: RecordFileTarget | null = row.contact_id
    ? { kind: "contact", id: row.contact_id }
    : row.company_id
      ? { kind: "company", id: row.company_id }
      : null;
  if (!target) return { ok: true, data: null };

  const table = target.kind === "contact" ? "contacts" : "companies";
  const record = await query<{ id: string } | null>(() =>
    supabase.from(table).select("id").eq("tenant_id", tenantId).eq("id", target.id).maybeSingle(),
  );
  if (!record.ok) return { ok: false, error: RECORD_FILE.failed, cause: record.error };
  if (!record.data) return { ok: true, data: null };

  const signed = await createSignedTenantFileUrl(tenantId, row.storage_path);
  if (!signed.ok) {
    if (signed.reason === "not_configured") return { ok: false, error: RECORD_FILE.notConfigured };
    if (signed.reason === "invalid_key") return { ok: false, error: RECORD_FILE.fileNotFound };
    return {
      ok: false,
      error: RECORD_FILE.failed,
      cause: new AppError("CRM_DATA_FAILED", {
        detail: { stage: "record-file-link", fileId, status: signed.status ?? null },
      }),
    };
  }

  return { ok: true, data: { url: signed.data.url, name: row.name } };
}
