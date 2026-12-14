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
import { maskEmail, maskName, maskPhone } from "@/lib/clients/mask";
import { AppError, type ErrorCode } from "@/lib/errors";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { createLead } from "./contacts";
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

/**
 * D-312. The picker tells two people apart without naming either one: the mask
 * is built here, so the full name, email and phone never leave the server.
 */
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

    const found = await query<ContactPick[]>(() => request, "CRM_CONTACT_NOT_FOUND");
    if (!found.ok) return found;
    return {
      ok: true,
      data: found.data.map((contact) => ({
        id: contact.id,
        name: maskName(contact.name),
        email: maskEmail(contact.email),
        phone: maskPhone(contact.phone),
      })),
    };
  } catch (cause) {
    if (cause instanceof AppError) return { ok: false, error: cause };
    throw cause;
  }
}

/**
 * D-312. A staff delete names its target by a value only the client's own
 * customer would know, so the panel can do the job without listing or showing
 * anyone. Only the id comes back, so the answer cannot describe the person.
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
    const digits = phoneKey(value);
    if (!byEmail && !digits) return { ok: true, data: null };
    const phoneTail = digits ? digits.slice(-7) : "";

    const request = admin
      .from("contacts")
      .select("id, name, email, phone")
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .limit(50);

    const found = await query<Array<{ id: string; name: string; email: string | null; phone: string | null }>>(
      () =>
        byEmail
          ? request.ilike("email", value)
          : request.ilike("phone", `%${phoneTail}%`),
      "CRM_CONTACT_NOT_FOUND",
    );
    if (!found.ok) return found;

    const match = found.data.find((row) =>
      byEmail
        ? (row.email ?? "").trim().toLowerCase() === value.toLowerCase()
        : phoneKey(row.phone) === digits,
    );
    return { ok: true, data: match ? { id: match.id } : null };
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
          .select("id, name, email, phone, created_at")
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
        contact: {
          id: contact.data.id,
          name: maskName(contact.data.name),
          email: maskEmail(contact.data.email),
          phone: maskPhone(contact.data.phone),
          created_at: contact.data.created_at,
        },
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
