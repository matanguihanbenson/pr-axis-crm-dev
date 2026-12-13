import "server-only";

import { createHash, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import { query, type Result } from "./result";

export const REPLY_TOKEN_PATTERN = /^[0-9a-f]{32}$/;

export function hashReplyToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function isReplyTokenFormat(token: string): boolean {
  return REPLY_TOKEN_PATTERN.test(token);
}

/** The raw token is returned once, and only its hash is stored. */
export async function mintReplyToken(
  admin: SupabaseClient,
  tenantId: string,
  threadKey: string,
): Promise<Result<string>> {
  const token = randomBytes(16).toString("hex");
  const inserted = await query<{ id: string }>(() =>
    admin
      .from("mail_reply_tokens")
      .insert({
        tenant_id: tenantId,
        thread_key: threadKey,
        token_hash: hashReplyToken(token),
      })
      .select("id")
      .single<{ id: string }>(),
  );
  if (!inserted.ok) return inserted;
  return { ok: true, data: token };
}

export type ReplyTokenState = "ok" | "used" | "expired" | "unknown";

/**
 * A send checks the token it will put in Reply-To, without spending it. The
 * token is spent only when the customer answers. A token of another business
 * is not read: the tenant filter turns it into an unknown token.
 */
export async function checkReplyToken(
  admin: SupabaseClient,
  token: string,
  tenantId: string,
  now: Date = new Date(),
): Promise<Result<ReplyTokenState>> {
  const known = await query<{
    tenant_id: string;
    used_at: string | null;
    expires_at: string;
  } | null>(() =>
    admin
      .from("mail_reply_tokens")
      .select("tenant_id, used_at, expires_at")
      .eq("tenant_id", tenantId)
      .eq("token_hash", hashReplyToken(token))
      .maybeSingle<{ tenant_id: string; used_at: string | null; expires_at: string }>(),
  );
  if (!known.ok) return known;
  if (!known.data) return { ok: true, data: "unknown" };
  if (known.data.used_at) return { ok: true, data: "used" };
  const expiresAt = new Date(known.data.expires_at).getTime();
  if (Number.isFinite(expiresAt) && expiresAt <= now.getTime()) {
    return { ok: true, data: "expired" };
  }
  return { ok: true, data: "ok" };
}

export type ReplyTokenUse =
  | { tenantId: string; threadKey: string }
  | { refused: "token_unknown" | "token_used" | "token_expired"; tenantId: string | null };

/**
 * One atomic use. An unknown token and a spent token give different reasons so
 * the refusal row can name which one it was.
 */
export async function consumeReplyToken(
  admin: SupabaseClient,
  token: string,
  now?: Date,
): Promise<Result<ReplyTokenUse>> {
  const hash = hashReplyToken(token);
  const consumed = await query<{ tenant_id: string; thread_key: string } | null>(() =>
    admin
      .rpc("consume_reply_token", {
        p_hash: hash,
        ...(now === undefined ? {} : { p_now: now.toISOString() }),
      })
      .maybeSingle<{ tenant_id: string; thread_key: string }>(),
  );
  if (!consumed.ok) return consumed;

  if (consumed.data) {
    return {
      ok: true,
      data: { tenantId: consumed.data.tenant_id, threadKey: consumed.data.thread_key },
    };
  }

  // A refusal names which kind it was, and this read runs before the business
  // is known, so it is service role and cross-business on the token hash only.
  // The row it finds supplies the tenant_id for the refusal row, never a caller.
  const known = await query<{
    tenant_id: string;
    used_at: string | null;
    expires_at: string;
  } | null>(() =>
    admin
      .from("mail_reply_tokens")
      .select("tenant_id, used_at, expires_at")
      .eq("token_hash", hash)
      .maybeSingle<{ tenant_id: string; used_at: string | null; expires_at: string }>(),
  );
  if (!known.ok) return known;

  if (known.data) {
    if (known.data.used_at) {
      return {
        ok: true,
        data: { refused: "token_used", tenantId: known.data.tenant_id },
      };
    }
    const expiresAt = new Date(known.data.expires_at).getTime();
    if (Number.isFinite(expiresAt) && expiresAt <= (now ?? new Date()).getTime()) {
      return {
        ok: true,
        data: { refused: "token_expired", tenantId: known.data.tenant_id },
      };
    }
  }
  return { ok: true, data: { refused: "token_unknown", tenantId: null } };
}

/**
 * Give a spent token back when the message it arrived with could not be
 * stored. The provider retry can then finish instead of reading `token_used`.
 */
export async function releaseReplyToken(
  admin: SupabaseClient,
  token: string,
): Promise<Result<true>> {
  // The provider retry carries a reply address and a token hash, and the
  // business is only known after the token is read. Service role, cross-business
  // on the hash, and it sets one column back to null so the retry can finish.
  const released = await query<{ id: string }[]>(() =>
    admin
      .from("mail_reply_tokens")
      .update({ used_at: null })
      .eq("token_hash", hashReplyToken(token))
      .select("id"),
  );
  if (!released.ok) return released;
  return { ok: true, data: true };
}

export function replyTokenFailure(reason: string, cause?: unknown): AppError {
  return new AppError("CRM_MAIL_REPLY_REFUSED", {
    detail: {
      stage: "reply-token",
      reason,
      ...(cause === undefined ? {} : { thrown: cause instanceof Error ? cause.message : String(cause) }),
    },
    module: "mail",
  });
}
