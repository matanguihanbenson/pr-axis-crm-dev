import "server-only";

import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  INVOICE_FILE,
  INVOICE_FILE_BUCKET,
  validateInvoiceFile,
} from "@/lib/invoice-files";
import { AppError } from "@/lib/errors";
import { query, type Result } from "./result";

export type CustomerInvoiceFile = {
  id: string;
  invoiceId: string;
  name: string;
  sizeBytes: number;
  mimeType: string;
  addedOn: string;
  createdAt: string;
};

export type InvoiceFileResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; cause?: AppError };

type FileRow = {
  id: string;
  invoice_id: string;
  storage_path: string;
  name: string;
  size_bytes: number | string;
  mime_type: string;
  created_at: string;
};

const FILE_SELECT = "id, invoice_id, storage_path, name, size_bytes, mime_type, created_at";

function mapFile(row: FileRow): CustomerInvoiceFile {
  return {
    id: row.id,
    invoiceId: row.invoice_id,
    name: row.name,
    sizeBytes: Number(row.size_bytes),
    mimeType: row.mime_type,
    addedOn: row.created_at.slice(0, 10),
    createdAt: row.created_at,
  };
}

function safeStorageName(name: string): string {
  const cleaned = name.replace(/[^\w.-]+/g, "-").replace(/^-+|-+$/g, "");
  return (cleaned || "file").slice(-100);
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
 * Validate every file first, then upload to the private bucket and write the
 * metadata rows. A failure removes any object already uploaded, so a refused
 * or partial attempt leaves nothing behind.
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

  const prepared = checked.map(({ file, check }) => {
    const id = randomUUID();
    const mimeType = check.ok ? check.mimeType : file.type;
    return {
      id,
      file,
      mimeType,
      storagePath: `${tenantId}/${invoiceId}/${id}-${safeStorageName(file.name)}`,
    };
  });
  const uploaded: string[] = [];

  for (const entry of prepared) {
    const { error } = await admin.storage
      .from(INVOICE_FILE_BUCKET)
      .upload(entry.storagePath, entry.file, {
        contentType: entry.mimeType,
        upsert: false,
      });
    if (error) {
      if (uploaded.length > 0) {
        await admin.storage.from(INVOICE_FILE_BUCKET).remove(uploaded);
      }
      return {
        ok: false,
        error: INVOICE_FILE.failed,
        cause: new AppError("CRM_DATA_FAILED", {
          detail: { bucket: INVOICE_FILE_BUCKET, added: uploaded.length, thrown: error.message },
        }),
      };
    }
    uploaded.push(entry.storagePath);
  }

  const inserted = await admin
    .from("customer_invoice_files")
    .insert(
      prepared.map((entry) => ({
        id: entry.id,
        tenant_id: tenantId,
        invoice_id: invoiceId,
        storage_path: entry.storagePath,
        name: entry.file.name,
        size_bytes: entry.file.size,
        mime_type: entry.mimeType,
        added_by: addedBy || null,
      })),
    )
    .select(FILE_SELECT);
  if (inserted.error || !inserted.data) {
    if (uploaded.length > 0) {
      await admin.storage.from(INVOICE_FILE_BUCKET).remove(uploaded);
    }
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
    .select("id, invoice_id, storage_path")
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

  const removedObject = await admin.storage
    .from(INVOICE_FILE_BUCKET)
    .remove([found.data.storage_path]);
  if (removedObject.error) {
    return {
      ok: false,
      error: INVOICE_FILE.removeFailed,
      cause: new AppError("CRM_DATA_FAILED", {
        detail: {
          bucket: INVOICE_FILE_BUCKET,
          fileId,
          thrown: removedObject.error.message,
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
 * The tenant-scoped row is checked with the signed-in client first, then the
 * service role reads the private bucket object. Another business gets null.
 */
export async function downloadCustomerInvoiceFile(
  supabase: SupabaseClient,
  admin: SupabaseClient,
  tenantId: string,
  fileId: string,
): Promise<Result<{ file: CustomerInvoiceFile; bytes: ArrayBuffer } | null>> {
  const found = await query<FileRow | null>(() =>
    supabase
      .from("customer_invoice_files")
      .select(FILE_SELECT)
      .eq("tenant_id", tenantId)
      .eq("id", fileId)
      .maybeSingle(),
  );
  if (!found.ok) return found;
  if (!found.data) return { ok: true, data: null };

  const object = await admin.storage
    .from(INVOICE_FILE_BUCKET)
    .download(found.data.storage_path);
  if (object.error || !object.data) {
    return {
      ok: false,
      error: new AppError("CRM_DATA_FAILED", {
        detail: {
          bucket: INVOICE_FILE_BUCKET,
          fileId,
          thrown: object.error?.message ?? "empty download",
        },
      }),
    };
  }

  return {
    ok: true,
    data: { file: mapFile(found.data), bytes: await object.data.arrayBuffer() },
  };
}
