import "server-only";

import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  createSignedTenantFileUrl,
  deleteTenantFileObject,
  isFileStorageConfigured,
  putTenantFileObject,
} from "@/lib/file-storage";
import { INVOICE_FILE, validateInvoiceFile } from "@/lib/invoice-files";
import { AppError } from "@/lib/errors";
import { planLimitRefusal } from "./limits";
import { query, type Result } from "./result";

export type CustomerInvoiceFileStorage = "r2" | "supabase";

export type CustomerInvoiceFile = {
  id: string;
  invoiceId: string;
  name: string;
  sizeBytes: number;
  mimeType: string;
  addedOn: string;
  createdAt: string;
  storageBackend: CustomerInvoiceFileStorage;
};

export type InvoiceFileResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; cause?: AppError };

export type CustomerInvoiceFileLink = {
  file: CustomerInvoiceFile;
  url: string;
  expiresInSeconds: number;
};

type FileRow = {
  id: string;
  invoice_id: string;
  storage_path: string;
  storage_backend: CustomerInvoiceFileStorage | null;
  name: string;
  size_bytes: number | string;
  mime_type: string;
  created_at: string;
};

const FILE_SELECT =
  "id, invoice_id, storage_path, storage_backend, name, size_bytes, mime_type, created_at";

function backendOf(value: string | null): CustomerInvoiceFileStorage {
  return value === "r2" ? "r2" : "supabase";
}

function mapFile(row: FileRow): CustomerInvoiceFile {
  return {
    id: row.id,
    invoiceId: row.invoice_id,
    name: row.name,
    sizeBytes: Number(row.size_bytes),
    mimeType: row.mime_type,
    addedOn: row.created_at.slice(0, 10),
    createdAt: row.created_at,
    storageBackend: backendOf(row.storage_backend),
  };
}

function notConfiguredCause(stage: string): AppError {
  return new AppError("CRM_CONFIG_MISSING", {
    detail: { stage, storage: "r2", missing: "R2 file storage keys" },
  });
}

/** A tenant-scoped read: RLS and the tenant filter both point at one business. */
export async function listCustomerInvoiceFiles(
  supabase: SupabaseClient,
  tenantId: string,
  invoiceId: string,
): Promise<Result<CustomerInvoiceFile[]>> {
  const result = await query<FileRow[]>(() =>
    supabase
      .from("customer_invoice_files")
      .select(FILE_SELECT)
      .eq("tenant_id", tenantId)
      .eq("invoice_id", invoiceId)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true }),
  );
  if (!result.ok) return result;
  return { ok: true, data: (result.data ?? []).map(mapFile) };
}

/** One file row for this business, or null when it belongs to another business. */
export async function findCustomerInvoiceFile(
  supabase: SupabaseClient,
  tenantId: string,
  fileId: string,
): Promise<Result<CustomerInvoiceFile | null>> {
  const result = await query<FileRow | null>(() =>
    supabase
      .from("customer_invoice_files")
      .select(FILE_SELECT)
      .eq("tenant_id", tenantId)
      .eq("id", fileId)
      .maybeSingle(),
  );
  if (!result.ok) return result;
  return { ok: true, data: result.data ? mapFile(result.data) : null };
}

/**
 * Validate every file first, then upload to R2 and write the metadata rows. A
 * failure removes any object already uploaded, so a refused or partial attempt
 * leaves nothing behind.
 */
export async function addCustomerInvoiceFiles(
  admin: SupabaseClient,
  tenantId: string,
  invoiceId: string,
  addedBy: string,
  files: File[],
): Promise<InvoiceFileResult<CustomerInvoiceFile[]>> {
  // Service-role write with an explicit tenant filter; the action already
  // checked the signed-in owner and feature.
  const invoice = await admin
    .from("customer_invoices")
    .select("id")
    .eq("tenant_id", tenantId)
    .eq("id", invoiceId)
    .maybeSingle();
  if (invoice.error) {
    return {
      ok: false,
      error: INVOICE_FILE.failed,
      cause: new AppError("CRM_DATA_FAILED", {
        detail: { invoiceId, thrown: invoice.error.message },
      }),
    };
  }
  if (!invoice.data) return { ok: false, error: INVOICE_FILE.notInvoice };
  if (files.length === 0) return { ok: false, error: INVOICE_FILE.choose };

  const checked = files.map((file) => ({ file, check: validateInvoiceFile(file) }));
  const invalid = checked.find((entry) => !entry.check.ok);
  if (invalid && !invalid.check.ok) return { ok: false, error: invalid.check.error };

  const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
  const refusal = await planLimitRefusal(admin, tenantId, "files_mb", { bytes: totalBytes });
  if (refusal) return { ok: false, error: refusal };

  if (!isFileStorageConfigured()) {
    return { ok: false, error: INVOICE_FILE.notConfigured, cause: notConfiguredCause("invoice-file-upload") };
  }

  const prepared = checked.map(({ file, check }) => ({
    id: randomUUID(),
    file,
    mimeType: check.ok ? check.mimeType : file.type,
  }));
  const uploaded: string[] = [];

  const cleanup = async () => {
    for (const key of uploaded) {
      await deleteTenantFileObject(tenantId, key);
    }
  };

  for (const entry of prepared) {
    const stored = await putTenantFileObject({
      tenantId,
      scopeId: invoiceId,
      fileId: entry.id,
      contentType: entry.mimeType,
      body: new Uint8Array(await entry.file.arrayBuffer()),
    });
    if (!stored.ok) {
      await cleanup();
      if (stored.reason === "not_configured") {
        return {
          ok: false,
          error: INVOICE_FILE.notConfigured,
          cause: notConfiguredCause("invoice-file-upload"),
        };
      }
      return {
        ok: false,
        error: INVOICE_FILE.failed,
        cause: new AppError("CRM_DATA_FAILED", {
          detail: {
            stage: "invoice-file-upload",
            added: uploaded.length,
            storageReason: stored.reason,
            status: stored.status ?? null,
          },
        }),
      };
    }
    uploaded.push(stored.data.key);
  }

  const inserted = await admin
    .from("customer_invoice_files")
    .insert(
      prepared.map((entry, index) => ({
        id: entry.id,
        tenant_id: tenantId,
        invoice_id: invoiceId,
        storage_path: uploaded[index],
        storage_backend: "r2",
        name: entry.file.name,
        size_bytes: entry.file.size,
        mime_type: entry.mimeType,
        added_by: addedBy || null,
      })),
    )
    .select(FILE_SELECT);
  if (inserted.error || !inserted.data) {
    await cleanup();
    return {
      ok: false,
      error: INVOICE_FILE.failed,
      cause: new AppError("CRM_DATA_FAILED", {
        detail: { invoiceId, thrown: inserted.error?.message ?? "no row returned" },
      }),
    };
  }

  return {
    ok: true,
    data: (inserted.data as FileRow[])
      .map(mapFile)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)),
  };
}

/** Remove the stored object first, then the row that lists it. */
export async function removeCustomerInvoiceFile(
  admin: SupabaseClient,
  tenantId: string,
  fileId: string,
): Promise<InvoiceFileResult<{ invoiceId: string }>> {
  // Service-role lookup with an explicit tenant filter; a foreign file id
  // reads as not found and nothing is removed.
  const found = await admin
    .from("customer_invoice_files")
    .select("id, invoice_id, storage_path, storage_backend")
    .eq("tenant_id", tenantId)
    .eq("id", fileId)
    .maybeSingle();
  if (found.error) {
    return {
      ok: false,
      error: INVOICE_FILE.removeFailed,
      cause: new AppError("CRM_DATA_FAILED", {
        detail: { fileId, thrown: found.error.message },
      }),
    };
  }
  if (!found.data) return { ok: false, error: INVOICE_FILE.fileNotFound };
  if (backendOf(found.data.storage_backend) !== "r2") {
    return { ok: false, error: INVOICE_FILE.unavailable };
  }
  if (!isFileStorageConfigured()) {
    return { ok: false, error: INVOICE_FILE.notConfigured, cause: notConfiguredCause("invoice-file-delete") };
  }

  const removedObject = await deleteTenantFileObject(tenantId, found.data.storage_path);
  if (!removedObject.ok) {
    if (removedObject.reason === "not_configured") {
      return {
        ok: false,
        error: INVOICE_FILE.notConfigured,
        cause: notConfiguredCause("invoice-file-delete"),
      };
    }
    return {
      ok: false,
      error: removedObject.reason === "invalid_key" ? INVOICE_FILE.fileNotFound : INVOICE_FILE.removeFailed,
      cause:
        removedObject.reason === "invalid_key"
          ? undefined
          : new AppError("CRM_DATA_FAILED", {
              detail: {
                stage: "invoice-file-delete",
                fileId,
                storageReason: removedObject.reason,
                status: removedObject.status ?? null,
              },
            }),
    };
  }

  const removedRow = await admin
    .from("customer_invoice_files")
    .delete()
    .eq("tenant_id", tenantId)
    .eq("id", fileId);
  if (removedRow.error) {
    return {
      ok: false,
      error: INVOICE_FILE.removeFailed,
      cause: new AppError("CRM_DATA_FAILED", {
        detail: { fileId, thrown: removedRow.error.message },
      }),
    };
  }

  return { ok: true, data: { invoiceId: found.data.invoice_id } };
}

/**
 * The signed-in client checks the file row and the invoice belong to this
 * business, then R2 signs a five-minute download link for that one object.
 */
export async function createCustomerInvoiceFileLink(
  supabase: SupabaseClient,
  tenantId: string,
  fileId: string,
): Promise<InvoiceFileResult<CustomerInvoiceFileLink | null>> {
  const found = await query<FileRow | null>(() =>
    supabase
      .from("customer_invoice_files")
      .select(FILE_SELECT)
      .eq("tenant_id", tenantId)
      .eq("id", fileId)
      .maybeSingle(),
  );
  if (!found.ok) return { ok: false, error: INVOICE_FILE.failed, cause: found.error };
  const row = found.data;
  if (!row) return { ok: true, data: null };

  const invoice = await query<{ id: string } | null>(() =>
    supabase
      .from("customer_invoices")
      .select("id")
      .eq("tenant_id", tenantId)
      .eq("id", row.invoice_id)
      .maybeSingle(),
  );
  if (!invoice.ok) return { ok: false, error: INVOICE_FILE.failed, cause: invoice.error };
  if (!invoice.data) return { ok: true, data: null };
  if (backendOf(row.storage_backend) !== "r2") return { ok: true, data: null };

  const signed = await createSignedTenantFileUrl(tenantId, row.storage_path);
  if (!signed.ok) {
    if (signed.reason === "not_configured") {
      return {
        ok: false,
        error: INVOICE_FILE.notConfigured,
        cause: notConfiguredCause("invoice-file-link"),
      };
    }
    if (signed.reason === "invalid_key") {
      return { ok: false, error: INVOICE_FILE.fileNotFound };
    }
    return {
      ok: false,
      error: INVOICE_FILE.failed,
      cause: new AppError("CRM_DATA_FAILED", {
        detail: { stage: "invoice-file-link", fileId, status: signed.status ?? null },
      }),
    };
  }

  return {
    ok: true,
    data: {
      file: mapFile(row),
      url: signed.data.url,
      expiresInSeconds: signed.data.expiresInSeconds,
    },
  };
}
