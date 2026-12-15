import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import { query, type Result } from "./result";

/** One stored inbound message. The body is text and is never rendered as HTML. */
export type MailRow = {
  id: string;
  tenant_id: string | null;
  tenant_code: string;
  address: string;
  sender: string;
  subject: string;
  body_text: string;
  thread_key: string;
  provider_message_id: string;
  mail_check: Record<string, unknown>;
  state:
    | "unverified"
    | "forwarded"
    | "quarantined"
    | "failed"
    | "refused"
    | "held"
    | "sending"
    | "forward_failed";
  sender_changed: boolean;
  refusal_reason: string | null;
  held_reason: string | null;
  received_at: string;
};

export type NewMailRow = {
  tenantId: string | null;
  tenantCode: string;
  address: string;
  sender: string;
  subject: string;
  bodyText: string;
  threadKey: string;
  providerMessageId: string;
  mailCheck: Record<string, unknown>;
  state: MailRow["state"];
  senderChanged?: boolean;
  refusalReason?: string;
  heldReason?: string;
  receivedAt?: string;
};

export async function findTenantByMailCode(
  admin: SupabaseClient,
  code: string,
): Promise<Result<{ id: string; slug: string } | null>> {
  return query<{ id: string; slug: string } | null>(() =>
    admin
      .from("tenants")
      .select("id, slug")
      .eq("slug", code)
      .neq("status", "offboarded")
      .is("deleted_at", null)
      .maybeSingle<{ id: string; slug: string }>(),
  );
}

/** An exact, case-insensitive match of the sender to a live contact. */
export async function senderIsContact(
  admin: SupabaseClient,
  tenantId: string,
  sender: string,
): Promise<Result<boolean>> {
  const pattern = sender.trim().replace(/[\\%_]/g, "\\$&");
  const found = await query<{ id: string } | null>(() =>
    admin
      .from("contacts")
      .select("id")
      .eq("tenant_id", tenantId)
      .ilike("email", pattern)
      .is("deleted_at", null)
      .limit(1)
      .maybeSingle<{ id: string }>(),
  );
  if (!found.ok) return found;
  return { ok: true, data: Boolean(found.data) };
}

/**
 * One writer for an inbound row. The unique provider message id is the
 * idempotency key: a provider retry returns the first row and writes nothing.
 */
export async function recordInboundMail(
  admin: SupabaseClient,
  input: NewMailRow,
): Promise<Result<{ row: MailRow; duplicate: boolean }>> {
  const inserted = await query<MailRow>(() =>
    admin
      .from("mail_messages")
      .insert({
        tenant_id: input.tenantId,
        tenant_code: input.tenantCode,
        address: input.address,
        sender: input.sender,
        subject: input.subject,
        body_text: input.bodyText,
        thread_key: input.threadKey,
        provider_message_id: input.providerMessageId,
        mail_check: input.mailCheck,
        state: input.state,
        sender_changed: input.senderChanged ?? false,
        refusal_reason: input.refusalReason ?? null,
        held_reason: input.heldReason ?? null,
        ...(input.receivedAt ? { received_at: input.receivedAt } : {}),
      })
      .select("*")
      .single<MailRow>(),
    "CRM_MAIL_FAILED",
  );

  if (inserted.ok) return { ok: true, data: { row: inserted.data, duplicate: false } };

  const duplicate =
    inserted.error.detail?.code === "23505" ||
    /duplicate key/i.test(inserted.error.detail?.thrown as string);

  if (duplicate) {
    // The retry returns the row of the same business, or the row with no
    // business at all. A provider id of another business is never read.
    // Service role: a mail to an address that named no business has no tenant,
    // and only that one row is read back.
    const existing =
      input.tenantId === null
        ? await query<MailRow | null>(
            () =>
              admin
                .from("mail_messages")
                .select("*")
                .is("tenant_id", null)
                .eq("provider_message_id", input.providerMessageId)
                .maybeSingle<MailRow>(),
            "CRM_MAIL_FAILED",
          )
        : await query<MailRow | null>(
            () =>
              admin
                .from("mail_messages")
                .select("*")
                .eq("tenant_id", input.tenantId)
                .eq("provider_message_id", input.providerMessageId)
                .maybeSingle<MailRow>(),
            "CRM_MAIL_FAILED",
          );
    if (existing.ok && existing.data) {
      return { ok: true, data: { row: existing.data, duplicate: true } };
    }
  }

  return { ok: false, error: inserted.error };
}

/**
 * The forward state is the truth a provider retry reads. A row keeps
 * `forward_failed` until the send works, so a retry sends it again.
 */
export async function setMailForwardState(
  admin: SupabaseClient,
  input: { tenantId: string; id: string; failed: boolean },
): Promise<Result<true>> {
  const updated = await query<{ id: string }[]>(() =>
    admin
      .from("mail_messages")
      .update({ state: input.failed ? "forward_failed" : "forwarded" })
      .eq("tenant_id", input.tenantId)
      .eq("id", input.id)
      .select("id"),
  );
  if (!updated.ok) return updated;
  return { ok: true, data: true };
}

export async function findTenantById(
  admin: SupabaseClient,
  id: string,
): Promise<Result<{ id: string; slug: string } | null>> {
  return query<{ id: string; slug: string } | null>(() =>
    admin
      .from("tenants")
      .select("id, slug")
      .eq("id", id)
      .is("deleted_at", null)
      .maybeSingle<{ id: string; slug: string }>(),
  );
}

/**
 * A provider retry must be answered before a reply token is spent, so this one
 * read is service role and cross-business: the provider message id is the only
 * key at that moment. The row's own tenant_id scopes everything after it, and
 * the route answers before it writes or forwards anything.
 */
export async function findMailByProviderId(
  admin: SupabaseClient,
  providerMessageId: string,
): Promise<Result<MailRow | null>> {
  return query<MailRow | null>(() =>
    admin
      .from("mail_messages")
      .select("*")
      .eq("provider_message_id", providerMessageId)
      .maybeSingle<MailRow>(),
    "CRM_MAIL_FAILED",
  );
}

/**
 * The state the quarantine view reads. Only this tenant's quarantined rows,
 * newest first, and the body stays plain text.
 */
export async function listQuarantinedMail(
  admin: SupabaseClient,
  tenantId: string,
  limit = 50,
): Promise<Result<MailRow[]>> {
  return query<MailRow[]>(() =>
    admin
      .from("mail_messages")
      .select("*")
      .eq("tenant_id", tenantId)
      .eq("state", "quarantined")
      .order("received_at", { ascending: false })
      .limit(limit),
  );
}

export function newMailFailure(reason: string, cause?: unknown): AppError {
  return new AppError("CRM_MAIL_FAILED", {
    detail: {
      stage: "mail-inbound",
      reason,
      ...(cause === undefined
        ? {}
        : { thrown: cause instanceof Error ? cause.message : String(cause) }),
    },
  });
}
