import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { query, type Result } from "./result";

export type OutboxClaim = {
  outboxId: string | null;
  state: "sending" | "sent" | "in_flight";
  providerMessageId: string | null;
};

export async function claimMailOutbox(
  admin: SupabaseClient,
  input: {
    tenantId: string;
    messageKey: string;
    reason: string;
    threadKey?: string | null;
  },
): Promise<Result<OutboxClaim>> {
  const claimed = await query<{
    outbox_id: string | null;
    state: string;
    provider_message_id: string | null;
  } | null>(() =>
    admin
      .rpc("claim_mail_outbox", {
        p_tenant_id: input.tenantId,
        p_message_key: input.messageKey,
        p_reason: input.reason,
        p_thread_key: input.threadKey ?? null,
      })
      .maybeSingle<{
        outbox_id: string | null;
        state: string;
        provider_message_id: string | null;
      }>(),
  );
  if (!claimed.ok) return claimed;
  if (!claimed.data) {
    return { ok: true, data: { outboxId: null, state: "in_flight", providerMessageId: null } };
  }

  const state =
    claimed.data.state === "sent"
      ? "sent"
      : claimed.data.state === "sending"
        ? "sending"
        : "in_flight";

  return {
    ok: true,
    data: {
      outboxId: claimed.data.outbox_id,
      state,
      providerMessageId: claimed.data.provider_message_id,
    },
  };
}

export async function findSentMailOutbox(
  admin: SupabaseClient,
  tenantId: string,
  messageKey: string,
): Promise<Result<{ outboxId: string; providerMessageId: string | null } | null>> {
  return query<{ id: string; provider_message_id: string | null } | null>(() =>
    admin
      .from("mail_outbox")
      .select("id, provider_message_id")
      .eq("tenant_id", tenantId)
      .eq("message_key", messageKey)
      .eq("state", "sent")
      .maybeSingle<{ id: string; provider_message_id: string | null }>(),
  ).then((found) =>
    found.ok
      ? {
          ok: true as const,
          data: found.data
            ? {
                outboxId: found.data.id,
                providerMessageId: found.data.provider_message_id,
              }
            : null,
        }
      : found,
  );
}

/** The last reply that left this thread, for the one-a-day loop guard. */
export async function latestSentReplyAt(
  admin: SupabaseClient,
  tenantId: string,
  threadKey: string,
): Promise<Result<string | null>> {
  const found = await query<{ sent_at: string | null } | null>(() =>
    admin
      .from("mail_outbox")
      .select("sent_at")
      .eq("tenant_id", tenantId)
      .eq("thread_key", threadKey)
      .eq("state", "sent")
      .not("sent_at", "is", null)
      .order("sent_at", { ascending: false })
      .limit(1)
      .maybeSingle<{ sent_at: string | null }>(),
  );
  if (!found.ok) return found;
  return { ok: true, data: found.data?.sent_at ?? null };
}

export async function completeMailOutbox(
  admin: SupabaseClient,
  input: { tenantId: string; outboxId: string; provider: string; providerMessageId: string },
): Promise<Result<true>> {
  const updated = await query<{ id: string }[]>(() =>
    admin
      .from("mail_outbox")
      .update({
        state: "sent",
        provider: input.provider,
        provider_message_id: input.providerMessageId,
        sent_at: new Date().toISOString(),
        error: null,
      })
      .eq("tenant_id", input.tenantId)
      .eq("id", input.outboxId)
      .select("id"),
  );
  if (!updated.ok) return updated;
  return { ok: true, data: true };
}

export async function failMailOutbox(
  admin: SupabaseClient,
  input: { tenantId: string; outboxId: string; provider: string; error: string },
): Promise<Result<true>> {
  const updated = await query<{ id: string }[]>(() =>
    admin
      .from("mail_outbox")
      .update({
        state: "failed",
        provider: input.provider,
        error: input.error,
        sent_at: null,
      })
      .eq("tenant_id", input.tenantId)
      .eq("id", input.outboxId)
      .select("id"),
  );
  if (!updated.ok) return updated;
  return { ok: true, data: true };
}
