import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError, databaseErrorDetail } from "@/lib/errors";
import { firstTwoLines } from "@/lib/mail/replies";
import { query, type Result } from "./result";

/**
 * Inbound replies. A matched reply is scoped to one tenant and one contact;
 * an unmatched reply has no tenant and is readable only by the platform admin.
 * The body is plain text only and marked `untrusted_data` for any future AI.
 */

export type EmailReplyRow = {
  id: string;
  tenant_id: string | null;
  contact_id: string | null;
  matched: boolean;
  unmatched_reason: "business" | "contact" | null;
  from_email: string;
  from_name: string | null;
  to_address: string;
  subject: string;
  body_text: string;
  body_full_text: string;
  provider_message_id: string;
  received_at: string;
  is_read: boolean;
  ai_treatment: "untrusted_data";
  created_at: string;
};

export type NewEmailReply = {
  tenantId: string | null;
  contactId: string | null;
  matched: boolean;
  unmatchedReason: "business" | "contact" | null;
  fromEmail: string;
  fromName: string | null;
  toAddress: string;
  subject: string;
  bodyText: string;
  bodyFullText: string;
  providerMessageId: string;
  receivedAt: string;
};

export type InboxReplyItem = {
  id: string;
  contactId: string | null;
  contactName: string;
  fromEmail: string;
  subject: string;
  preview: string;
  receivedAt: string;
  isRead: boolean;
};

export type ContactReplyItem = {
  id: string;
  contactId: string;
  fromEmail: string;
  fromName: string | null;
  subject: string;
  bodyText: string;
  bodyFullText: string;
  receivedAt: string;
};

export type UnmatchedReplyItem = {
  id: string;
  fromEmail: string;
  fromName: string | null;
  toAddress: string;
  subject: string;
  preview: string;
  receivedAt: string;
  reason: "business" | "contact";
};

const REPLY_COLUMNS =
  "id, tenant_id, contact_id, matched, unmatched_reason, from_email, from_name, to_address, subject, body_text, body_full_text, provider_message_id, received_at, is_read, ai_treatment, created_at";

/** Exact, case-insensitive sender email match within one tenant only. */
export async function findContactByEmail(
  admin: SupabaseClient,
  tenantId: string,
  email: string,
): Promise<Result<{ id: string; name: string } | null>> {
  const pattern = email.trim().replace(/[\\%_]/g, "\\$&");
  return query<{ id: string; name: string } | null>(() =>
    admin
      .from("contacts")
      .select("id, name")
      .eq("tenant_id", tenantId)
      .ilike("email", pattern)
      .is("deleted_at", null)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle<{ id: string; name: string }>(),
  );
}

export async function findReplyByProviderMessageId(
  admin: SupabaseClient,
  providerMessageId: string,
): Promise<Result<EmailReplyRow | null>> {
  // Service-role dedupe lookup by provider message id for the Resend inbound webhook.
  return query<EmailReplyRow | null>(() =>
    admin
      .from("email_replies")
      .select(REPLY_COLUMNS)
      .eq("provider_message_id", providerMessageId)
      .maybeSingle<EmailReplyRow>(),
  );
}

/** One writer. The unique provider message id makes a provider retry a no-op. */
export async function recordEmailReply(
  admin: SupabaseClient,
  input: NewEmailReply,
): Promise<Result<{ row: EmailReplyRow; duplicate: boolean }>> {
  const inserted = await admin
    .from("email_replies")
    .insert({
      tenant_id: input.tenantId,
      contact_id: input.contactId,
      matched: input.matched,
      unmatched_reason: input.unmatchedReason,
      from_email: input.fromEmail,
      from_name: input.fromName,
      to_address: input.toAddress,
      subject: input.subject,
      body_text: input.bodyText,
      body_full_text: input.bodyFullText,
      provider_message_id: input.providerMessageId,
      received_at: input.receivedAt,
      ai_treatment: "untrusted_data",
    })
    .select(REPLY_COLUMNS)
    .single<EmailReplyRow>();

  if (!inserted.error && inserted.data) {
    return { ok: true, data: { row: inserted.data, duplicate: false } };
  }
  if (inserted.error?.code === "23505") {
    const existing = await findReplyByProviderMessageId(admin, input.providerMessageId);
    if (!existing.ok) return existing;
    if (existing.data) {
      return { ok: true, data: { row: existing.data, duplicate: true } };
    }
  }
  return {
    ok: false,
    error: new AppError("CRM_DATA_FAILED", {
      detail: databaseErrorDetail(inserted.error ?? { message: "Reply insert returned no row." }),
    }),
  };
}

type InboxReplyRow = {
  id: string;
  contact_id: string | null;
  from_email: string;
  subject: string;
  body_text: string;
  body_full_text: string;
  received_at: string;
  is_read: boolean;
  contacts: { name: string } | Array<{ name: string }> | null;
};

/** Matched replies for one tenant, newest first. Tenant filter is explicit. */
export async function listInboxReplies(
  supabase: SupabaseClient,
  tenantId: string,
  limit = 50,
): Promise<Result<InboxReplyItem[]>> {
  const rows = await query<InboxReplyRow[]>(() =>
    supabase
      .from("email_replies")
      .select(
        "id, contact_id, from_email, subject, body_text, body_full_text, received_at, is_read, contacts(name)",
      )
      .eq("tenant_id", tenantId)
      .eq("matched", true)
      .order("received_at", { ascending: false })
      .limit(limit),
  );
  if (!rows.ok) return rows;

  return {
    ok: true,
    data: (rows.data ?? []).map((row) => {
      const contact = Array.isArray(row.contacts) ? row.contacts[0] : row.contacts;
      const body = row.body_text.trim() || row.body_full_text.trim();
      return {
        id: row.id,
        contactId: row.contact_id,
        contactName: contact?.name?.trim() || row.from_email,
        fromEmail: row.from_email,
        subject: row.subject.trim() || "(no subject)",
        preview: firstTwoLines(body).join("\n") || "No text in this reply.",
        receivedAt: row.received_at,
        isRead: row.is_read,
      };
    }),
  };
}

/** Matched replies for one contact's timeline, newest first. */
export async function readRepliesForContact(
  supabase: SupabaseClient,
  tenantId: string,
  contactId: string,
  limit = 50,
): Promise<Result<ContactReplyItem[]>> {
  const rows = await query<EmailReplyRow[]>(() =>
    supabase
      .from("email_replies")
      .select(REPLY_COLUMNS)
      .eq("tenant_id", tenantId)
      .eq("contact_id", contactId)
      .eq("matched", true)
      .order("received_at", { ascending: false })
      .limit(limit),
  );
  if (!rows.ok) return rows;
  return {
    ok: true,
    data: rows.data.map((row) => ({
      id: row.id,
      contactId: row.contact_id ?? contactId,
      fromEmail: row.from_email,
      fromName: row.from_name,
      subject: row.subject.trim() || "(no subject)",
      bodyText: row.body_text,
      bodyFullText: row.body_full_text,
      receivedAt: row.received_at,
    })),
  };
}

/** The owner marks a reply New or Read. Scoped to the session's own tenant. */
export async function setReplyRead(
  supabase: SupabaseClient,
  tenantId: string,
  replyId: string,
  isRead: boolean,
): Promise<Result<boolean>> {
  const updated = await query<Array<{ id: string }>>(() =>
    supabase
      .from("email_replies")
      .update({ is_read: isRead })
      .eq("tenant_id", tenantId)
      .eq("id", replyId)
      .eq("matched", true)
      .select("id"),
  );
  if (!updated.ok) return updated;
  return { ok: true, data: updated.data.length > 0 };
}

/** Admin-only list of replies that could not be matched to a business. */
export async function listUnmatchedReplies(
  admin: SupabaseClient,
  limit = 50,
): Promise<Result<UnmatchedReplyItem[]>> {
  // Service-role read for the admin-only unmatched replies screen; no tenant sees it.
  const rows = await query<EmailReplyRow[]>(() =>
    admin
      .from("email_replies")
      .select(REPLY_COLUMNS)
      .eq("matched", false)
      .is("tenant_id", null)
      .order("received_at", { ascending: false })
      .limit(limit),
  );
  if (!rows.ok) return rows;
  return {
    ok: true,
    data: rows.data.map((row) => {
      const body = row.body_text.trim() || row.body_full_text.trim();
      return {
        id: row.id,
        fromEmail: row.from_email,
        fromName: row.from_name,
        toAddress: row.to_address,
        subject: row.subject.trim() || "(no subject)",
        preview: firstTwoLines(body).join("\n") || "No text in this reply.",
        receivedAt: row.received_at,
        reason: row.unmatched_reason ?? "business",
      };
    }),
  };
}
