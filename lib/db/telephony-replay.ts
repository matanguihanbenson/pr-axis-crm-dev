import "server-only";

import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

/** How long a claim with no result is treated as in flight before a retry may take it. */
export const TELEPHONY_PROCESSING_LEASE_SECONDS = 5 * 60;

/** How long a processed call is remembered so a late provider retry is still a duplicate. */
export const TELEPHONY_PROCESSED_TTL_SECONDS = 24 * 60 * 60;

/** All ledger rows share this prefix, so pruning never touches a real setting. */
const ROW_PREFIX = "telephony_replay:";
const PROCESSING = "processing";
const PROCESSED = "processed";

export type TelephonyCallClaim =
  | { ok: true; state: "new" | "processing" | "processed" }
  | { ok: false; error: string };

export type LedgerWrite = { ok: true } | { ok: false; error: string };

/** Hashed so a stored row never carries a usable signature or call id. */
function rowKey(key: string): string {
  return `${ROW_PREFIX}${createHash("sha256").update(key).digest("hex")}`;
}

/**
 * Drop claims whose attempt died and processed calls past their retention. A
 * stale `processing` row must expire, or a crashed attempt would block the
 * call forever; a `processed` row must outlive the provider's retry window.
 */
async function prune(admin: SupabaseClient, leaseSeconds: number): Promise<string | null> {
  const leaseCutoff = new Date(Date.now() - leaseSeconds * 1000).toISOString();
  const processedCutoff = new Date(
    Date.now() - TELEPHONY_PROCESSED_TTL_SECONDS * 1000,
  ).toISOString();

  const stale = await admin
    .from("system_settings")
    .delete()
    .like("key", `${ROW_PREFIX}%`)
    .eq("value", PROCESSING)
    .lt("updated_at", leaseCutoff);
  if (stale.error) return stale.error.message;

  const expired = await admin
    .from("system_settings")
    .delete()
    .like("key", `${ROW_PREFIX}%`)
    .eq("value", PROCESSED)
    .lt("updated_at", processedCutoff);
  if (expired.error) return expired.error.message;

  return null;
}

/**
 * Claim one call for processing. The primary key makes the insert the atomic
 * decision, so two instances cannot both accept the same call. An existing row
 * says whether the call finished or is still running; both are duplicates, and
 * neither may write. A store error is returned, never treated as a claim or a
 * duplicate, so the route can fail closed.
 */
export async function claimTelephonyCall(
  admin: SupabaseClient,
  key: string,
  options: { leaseSeconds?: number } = {},
): Promise<TelephonyCallClaim> {
  const pruneError = await prune(
    admin,
    options.leaseSeconds ?? TELEPHONY_PROCESSING_LEASE_SECONDS,
  );
  if (pruneError) return { ok: false, error: pruneError };

  const row = rowKey(key);
  const { error } = await admin
    .from("system_settings")
    .insert({ key: row, value: PROCESSING, updated_at: new Date().toISOString() });

  if (!error) return { ok: true, state: "new" };
  if (error.code !== "23505") return { ok: false, error: error.message };

  const { data, error: readError } = await admin
    .from("system_settings")
    .select("value")
    .eq("key", row)
    .maybeSingle<{ value: string }>();
  if (readError) return { ok: false, error: readError.message };

  // A row that vanished between the insert and the read was pruned as stale.
  // Treat it as in flight: a second automation is worse than a rejected retry.
  if (data?.value === PROCESSED) return { ok: true, state: "processed" };
  return { ok: true, state: "processing" };
}

/**
 * Mark a call processed after its automation was delivered. From here a
 * provider retry is a duplicate for the whole retention window.
 */
export async function completeTelephonyCall(
  admin: SupabaseClient,
  key: string,
): Promise<LedgerWrite> {
  const { error } = await admin
    .from("system_settings")
    .update({ value: PROCESSED, updated_at: new Date().toISOString() })
    .eq("key", rowKey(key));
  return error ? { ok: false, error: error.message } : { ok: true };
}

/**
 * Give a claim back after an attempt wrote no automation, so the next provider
 * retry can process the call. Only an in-flight claim is released; a processed
 * call is never made retryable.
 */
export async function releaseTelephonyCall(
  admin: SupabaseClient,
  key: string,
): Promise<LedgerWrite> {
  const { error } = await admin
    .from("system_settings")
    .delete()
    .eq("key", rowKey(key))
    .eq("value", PROCESSING);
  return error ? { ok: false, error: error.message } : { ok: true };
}
