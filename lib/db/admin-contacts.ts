import "server-only";

import {
  IMPORT_ROW_LIMIT,
  type ContactMergeInfo,
  type ImportContact,
  type ImportField,
  type ImportMapping,
  type ImportReport,
  type ImportSkipped,
} from "@/lib/contact-import";
import { emailKey, phoneKey } from "./contacts";
import { AppError, type ErrorCode } from "@/lib/errors";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { createLead } from "./contacts";
import { query, type Result } from "./result";

export type {
  ContactMergeInfo,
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

/**
 * D-312 amendment (15 Dec 2026). A staff delete or merge names its target by a
 * value only the client's own customer would know. The database compares the
 * typed email or phone and returns one id, never the contact's name, email or
 * phone. The answer cannot describe the person.
 */
export async function findTenantCustomerByIdentity(
  tenantId: string,
  identity: string,
): Promise<Result<{ id: string } | null>> {
  try {
    const value = identity.trim();
    if (!value) return { ok: true, data: null };

    const admin = client();
    const byEmail = value.includes("@");
    const email = byEmail ? emailKey(value) : null;
    const phone = byEmail ? null : phoneKey(value);
    if (!email && !phone) return { ok: true, data: null };

    const found = await query<string | null>(
      () =>
        admin.rpc("find_tenant_contact_id_by_identity", {
          p_tenant_id: tenantId,
          p_email: email,
          p_phone_key: phone,
        }),
      "CRM_CONTACT_NOT_FOUND",
    );
    if (!found.ok) return found;
    return { ok: true, data: found.data ? { id: found.data } : null };
  } catch (cause) {
    if (cause instanceof AppError) return { ok: false, error: cause };
    throw cause;
  }
}

/**
 * D-312 amendment (15 Dec 2026). The merge screen gets two counts and nothing
 * about the contact: no name, email, phone or created date, masked or full.
 */
export async function getContactMergeInfo(
  tenantId: string,
  contactId: string,
): Promise<Result<ContactMergeInfo>> {
  try {
    const admin = client();
    const [exists, messages, appointments] = await Promise.all([
      admin
        .from("contacts")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tenantId)
        .eq("id", contactId),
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

    if (exists.error || (exists.count ?? 0) === 0) {
      return { ok: false, error: new AppError("CRM_CONTACT_NOT_FOUND") };
    }
    if (messages.error || appointments.error) {
      return {
        ok: false,
        error: new AppError("CRM_CONTACT_NOT_FOUND", {
          detail: { message: (messages.error ?? appointments.error)?.message },
        }),
      };
    }

    return {
      ok: true,
      data: {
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

    const readCell = (cells: string[], field: ImportField) => {
      const column = used.indexOf(field);
      return column === -1 ? "" : (cells[column] ?? "").trim();
    };

    const parsed = rows.map((cells, index) => ({
      rowNumber: index + 2,
      name: readCell(cells, "name"),
      email: readCell(cells, "email"),
      phone: readCell(cells, "phone"),
      notes: readCell(cells, "notes"),
    }));

    const emailKeys = [...new Set(parsed.map((row) => emailKey(row.email)).filter(Boolean))] as string[];
    const phoneKeys = [...new Set(parsed.map((row) => phoneKey(row.phone)).filter(Boolean))] as string[];
    const knownEmails = new Set<string>();
    const knownPhones = new Set<string>();

    if (emailKeys.length > 0 || phoneKeys.length > 0) {
      const matches = await query<{ emails: boolean[]; phones: boolean[] } | null>(
        () =>
          admin.rpc("tenant_import_identity_matches", {
            p_tenant_id: tenantId,
            p_emails: emailKeys,
            p_phones: phoneKeys,
          }),
        "CRM_IMPORT_INVALID",
      );
      if (!matches.ok) return matches;
      emailKeys.forEach((key, index) => {
        if (matches.data?.emails?.[index]) knownEmails.add(key);
      });
      phoneKeys.forEach((key, index) => {
        if (matches.data?.phones?.[index]) knownPhones.add(key);
      });
    }

    const fileEmails = new Set<string>();
    const filePhones = new Set<string>();

    const ready: ImportContact[] = [];
    const skipped: ImportSkipped[] = [];

    parsed.forEach((row) => {
      const { rowNumber, name, email, phone, notes } = row;

      if (!name) {
        skipped.push({ row: rowNumber, reason: "Missing name" });
        return;
      }
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        skipped.push({ row: rowNumber, reason: "Invalid email" });
        return;
      }

      const emailId = emailKey(email);
      const phoneId = phoneKey(phone);
      if (emailId && fileEmails.has(emailId)) {
        skipped.push({ row: rowNumber, reason: "Duplicate email in the file" });
        return;
      }
      if (phoneId && filePhones.has(phoneId)) {
        skipped.push({ row: rowNumber, reason: "Duplicate phone in the file" });
        return;
      }
      if (emailId && knownEmails.has(emailId)) {
        skipped.push({ row: rowNumber, reason: "Email already on another contact" });
        return;
      }
      if (phoneId && knownPhones.has(phoneId)) {
        skipped.push({ row: rowNumber, reason: "Phone already on another contact" });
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
    },
  };
}

/**
 * Every row goes through the one lead writer, so an imported person gets the
 * duplicate check and the first card like any other intake. A race match is
 * reported as skipped instead of making a second person.
 */
export async function importTenantContactRows(
  tenantId: string,
  headers: string[],
  rows: string[][],
  mapping: ImportMapping,
): Promise<Result<ImportReport>> {
  const planned = await planImport(tenantId, headers, rows, mapping);
  if (!planned.ok) return planned;

  const admin = client();
  const skipped = [...planned.data.skipped];
  let created = 0;

  for (const row of planned.data.ready) {
    const result = await createLead(admin, tenantId, {
      name: row.name,
      phone: row.phone ?? "",
      email: row.email,
      notes: row.notes,
      source: "import",
    });
    if (!result.ok) return { ok: false, error: result.error };
    if (result.data.created) {
      created += 1;
    } else {
      skipped.push({
        row: skipped.length + 2,
        reason: "Already on your list",
      });
    }
  }

  return {
    ok: true,
    data: {
      total: planned.data.total,
      ready: created,
      skipped,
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
