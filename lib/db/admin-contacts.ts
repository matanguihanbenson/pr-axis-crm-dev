import "server-only";

import {
  IMPORT_ROW_LIMIT,
  type ContactMergeInfo,
  type ContactPick,
  type ImportContact,
  type ImportField,
  type ImportMapping,
  type ImportReport,
  type ImportSkipped,
} from "@/lib/contact-import";
import { AppError, type ErrorCode } from "@/lib/errors";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { query, type Result } from "./result";

export type {
  ContactMergeInfo,
  ContactPick,
  IMPORT_ROW_LIMIT,
  ImportContact,
  ImportField,
  ImportMapping,
  ImportReport,
  ImportSkipped,
};

function client() {
  const admin = getAdminSupabase();
  if (!admin) throw new AppError("CRM_CONFIG_MISSING");
  return admin;
}

function emailKey(value: string | null): string | null {
  const email = value?.trim().toLowerCase();
  return email ? email : null;
}

function phoneKey(value: string | null): string | null {
  const digits = value?.replace(/\D/g, "") ?? "";
  return digits.length > 0 ? digits : null;
}

/** The merge and delete functions raise their own code in the message. */
function codeFromFunction(error: AppError, fallback: ErrorCode): AppError {
  const thrown = error.detail.thrown;
  const text = typeof thrown === "string" ? thrown : "";
  for (const code of [
    "CRM_MERGE_SAME_CONTACT",
    "CRM_CONTACT_NOT_FOUND",
  ] as const) {
    if (text.includes(code)) return new AppError(code, { detail: error.detail });
  }
  return new AppError(fallback, { detail: error.detail });
}

export async function searchTenantContacts(
  tenantId: string,
  search: string,
): Promise<Result<ContactPick[]>> {
  try {
    const term = search.trim().replace(/[%_,]/g, (match) => `\\${match}`);
    const admin = client();

    let request = admin
      .from("contacts")
      .select("id, name, email, phone")
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .order("name", { ascending: true })
      .limit(8);

    if (term) {
      request = request.or(`name.ilike.%${term}%,email.ilike.%${term}%,phone.ilike.%${term}%`);
    }

    return await query<ContactPick[]>(() => request, "CRM_CONTACT_NOT_FOUND");
  } catch (cause) {
    if (cause instanceof AppError) return { ok: false, error: cause };
    throw cause;
  }
}

export async function getContactMergeInfo(
  tenantId: string,
  contactId: string,
): Promise<Result<ContactMergeInfo>> {
  try {
    const admin = client();
    const contact = await query<ContactMergeInfo["contact"] | null>(
      () =>
        admin
          .from("contacts")
          .select("id, name, email, phone, stage, created_at")
          .eq("tenant_id", tenantId)
          .eq("id", contactId)
          .maybeSingle<ContactMergeInfo["contact"]>(),
      "CRM_CONTACT_NOT_FOUND",
    );
    if (!contact.ok) return contact;
    if (!contact.data) return { ok: false, error: new AppError("CRM_CONTACT_NOT_FOUND") };

    const [messages, appointments] = await Promise.all([
      admin
        .from("messages")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tenantId)
        .eq("contact_id", contactId),
      admin
        .from("appointments")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tenantId)
        .eq("contact_id", contactId),
    ]);

    return {
      ok: true,
      data: {
        contact: contact.data,
        messages: messages.count ?? 0,
        appointments: appointments.count ?? 0,
      },
    };
  } catch (cause) {
    if (cause instanceof AppError) return { ok: false, error: cause };
    throw cause;
  }
}

/**
 * The one validation pass. The preview and the import both call it, so the
 * counts the admin approves are the rows the import writes.
 */
async function planImport(
  tenantId: string,
  headers: string[],
  rows: string[][],
  mapping: ImportMapping,
): Promise<Result<{ ready: ImportContact[]; skipped: ImportSkipped[]; total: number }>> {
  try {
    const admin = client();

    const used = headers.map((header) => mapping[header] ?? "skip");
    if (!used.includes("name")) {
      return { ok: false, error: new AppError("CRM_IMPORT_INVALID") };
    }
    if (rows.length > IMPORT_ROW_LIMIT) {
      return { ok: false, error: new AppError("CRM_IMPORT_TOO_LARGE") };
    }

    const existing = await query<Array<{ email: string | null; phone: string | null }>>(
      () => admin.from("contacts").select("email, phone").eq("tenant_id", tenantId),
      "CRM_IMPORT_INVALID",
    );
    if (!existing.ok) return existing;

    const knownEmails = new Set(existing.data.map((row) => emailKey(row.email)).filter(Boolean));
    const knownPhones = new Set(existing.data.map((row) => phoneKey(row.phone)).filter(Boolean));
    const fileEmails = new Set<string>();
    const filePhones = new Set<string>();

    const ready: ImportContact[] = [];
    const skipped: ImportSkipped[] = [];

    rows.forEach((cells, index) => {
      const rowNumber = index + 2;
      const read = (field: ImportField) => {
        const column = used.indexOf(field);
        return column === -1 ? "" : (cells[column] ?? "").trim();
      };

      const name = read("name");
      const email = read("email");
      const phone = read("phone");
      const notes = read("notes");

      if (!name) {
        skipped.push({ row: rowNumber, name: email || phone, reason: "Missing name" });
        return;
      }
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        skipped.push({ row: rowNumber, name, reason: "Invalid email" });
        return;
      }

      const emailId = emailKey(email);
      const phoneId = phoneKey(phone);
      if (emailId && fileEmails.has(emailId)) {
        skipped.push({ row: rowNumber, name, reason: "Duplicate email in the file" });
        return;
      }
      if (phoneId && filePhones.has(phoneId)) {
        skipped.push({ row: rowNumber, name, reason: "Duplicate phone in the file" });
        return;
      }
      if (emailId && knownEmails.has(emailId)) {
        skipped.push({ row: rowNumber, name, reason: "Email already on another contact" });
        return;
      }
      if (phoneId && knownPhones.has(phoneId)) {
        skipped.push({ row: rowNumber, name, reason: "Phone already on another contact" });
        return;
      }

      if (emailId) fileEmails.add(emailId);
      if (phoneId) filePhones.add(phoneId);
      ready.push({
        name,
        email: email || null,
        phone: phone || null,
        notes: notes || null,
      });
    });

    return { ok: true, data: { ready, skipped, total: rows.length } };
  } catch (cause) {
    if (cause instanceof AppError) return { ok: false, error: cause };
    throw cause;
  }
}

export async function previewTenantContactImport(
  tenantId: string,
  headers: string[],
  rows: string[][],
  mapping: ImportMapping,
): Promise<Result<ImportReport>> {
  const planned = await planImport(tenantId, headers, rows, mapping);
  if (!planned.ok) return planned;
  if (planned.data.ready.length === 0 && planned.data.skipped.length === 0) {
    return { ok: false, error: new AppError("CRM_IMPORT_INVALID") };
  }
  return {
    ok: true,
    data: {
      total: planned.data.total,
      ready: planned.data.ready.length,
      skipped: planned.data.skipped,
      sample: planned.data.ready.slice(0, 5),
    },
  };
}

/** One multi-row insert is one statement, so a failure imports nothing. */
export async function importTenantContactRows(
  tenantId: string,
  headers: string[],
  rows: string[][],
  mapping: ImportMapping,
): Promise<Result<ImportReport>> {
  const planned = await planImport(tenantId, headers, rows, mapping);
  if (!planned.ok) return planned;

  const ready = planned.data.ready;
  if (ready.length === 0) {
    return {
      ok: true,
      data: {
        total: planned.data.total,
        ready: 0,
        skipped: planned.data.skipped,
        sample: [],
      },
    };
  }

  const admin = client();
  const now = new Date().toISOString();
  const inserted = await query<null>(async () => {
    const { error } = await admin.from("contacts").insert(
      ready.map((row) => ({
        tenant_id: tenantId,
        name: row.name,
        email: row.email,
        phone: row.phone ?? "",
        notes: row.notes,
        source: "import",
        stage: "New",
        last_activity_at: now,
      })),
    );
    return { data: null, error };
  }, "CRM_IMPORT_INVALID");
  if (!inserted.ok) return { ok: false, error: inserted.error };

  return {
    ok: true,
    data: {
      total: planned.data.total,
      ready: ready.length,
      skipped: planned.data.skipped,
      sample: [],
    },
  };
}

export async function mergeTenantContacts(
  tenantId: string,
  primaryContactId: string,
  duplicateContactId: string,
): Promise<Result<{ messages: number; appointments: number; form_submissions: number }>> {
  try {
    const admin = client();
    const moved = await query<{
      messages: number;
      appointments: number;
      form_submissions: number;
    }>(
      () =>
        admin.rpc("merge_tenant_contacts", {
          p_tenant_id: tenantId,
          p_primary_contact_id: primaryContactId,
          p_duplicate_contact_id: duplicateContactId,
        }),
      "CRM_CONTACT_NOT_FOUND",
    );
    if (!moved.ok) return { ok: false, error: codeFromFunction(moved.error, "CRM_CONTACT_NOT_FOUND") };
    return { ok: true, data: moved.data };
  } catch (cause) {
    if (cause instanceof AppError) return { ok: false, error: cause };
    throw cause;
  }
}

export async function deleteTenantCustomerData(
  tenantId: string,
  contactId: string,
): Promise<Result<{ messages: number; appointments: number; form_submissions: number }>> {
  try {
    const admin = client();
    const removed = await query<{
      messages: number;
      appointments: number;
      form_submissions: number;
    }>(
      () =>
        admin.rpc("delete_tenant_customer_data", {
          p_tenant_id: tenantId,
          p_contact_id: contactId,
        }),
      "CRM_CONTACT_NOT_FOUND",
    );
    if (!removed.ok) {
      return { ok: false, error: codeFromFunction(removed.error, "CRM_CONTACT_NOT_FOUND") };
    }
    return { ok: true, data: removed.data };
  } catch (cause) {
    if (cause instanceof AppError) return { ok: false, error: cause };
    throw cause;
  }
}
