import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { checkAddress } from "@/lib/mail/address";
import { query, type Result } from "./result";

declare const verifiedSenderBrand: unique symbol;

/**
 * An address a reply may go to. The brand cannot be written outside this file:
 * the only rows that become a `VerifiedSender` came from the database, and the
 * only row that reaches the database passed the mail check on an inbound
 * message. No body, subject, name or form field can make one.
 */
export type VerifiedSender = {
  readonly [verifiedSenderBrand]: true;
  readonly tenantId: string;
  readonly threadKey: string;
  readonly address: string;
  readonly verifiedAt: string;
};

type SenderRow = {
  tenant_id: string;
  thread_key: string;
  address: string;
  verified_at: string;
};

function toVerified(row: SenderRow): VerifiedSender | null {
  const checked = checkAddress(row.address);
  if (!checked.ok) return null;
  return {
    tenantId: row.tenant_id,
    threadKey: row.thread_key,
    address: checked.value,
    verifiedAt: row.verified_at,
  } as VerifiedSender;
}

async function readSender(
  admin: SupabaseClient,
  tenantId: string,
  threadKey: string,
): Promise<Result<SenderRow | null>> {
  return query<SenderRow | null>(() =>
    admin
      .from("mail_thread_senders")
      .select("tenant_id, thread_key, address, verified_at")
      .eq("tenant_id", tenantId)
      .eq("thread_key", threadKey)
      .maybeSingle<SenderRow>(),
  );
}

export async function findVerifiedSender(
  admin: SupabaseClient,
  tenantId: string,
  threadKey: string,
): Promise<Result<VerifiedSender | null>> {
  const found = await readSender(admin, tenantId, threadKey);
  if (!found.ok) return found;
  return { ok: true, data: found.data ? toVerified(found.data) : null };
}

/**
 * Store the sender of a message that passed the mail check. An existing row
 * wins: a new address on the same thread is not trusted by arriving, so the
 * old address stays the reply target and `changed` is true.
 */
export async function recordVerifiedSender(
  admin: SupabaseClient,
  input: {
    tenantId: string;
    threadKey: string;
    address: string;
    mailCheck: Record<string, unknown>;
  },
): Promise<Result<{ sender: VerifiedSender | null; changed: boolean }>> {
  const checked = checkAddress(input.address);
  if (!checked.ok || input.threadKey === "") {
    return { ok: true, data: { sender: null, changed: false } };
  }

  const existing = await readSender(admin, input.tenantId, input.threadKey);
  if (!existing.ok) return existing;

  if (existing.data) {
    return {
      ok: true,
      data: {
        sender: toVerified(existing.data),
        changed: existing.data.address.toLowerCase() !== checked.value.toLowerCase(),
      },
    };
  }

  const inserted = await query<SenderRow>(() =>
    admin
      .from("mail_thread_senders")
      .insert({
        tenant_id: input.tenantId,
        thread_key: input.threadKey,
        address: checked.value,
        mail_check: input.mailCheck,
      })
      .select("tenant_id, thread_key, address, verified_at")
      .single<SenderRow>(),
  );

  // A concurrent first message took the unique row. That row is the winner.
  if (!inserted.ok) {
    const winner = await readSender(admin, input.tenantId, input.threadKey);
    if (!winner.ok) return winner;
    if (!winner.data) return inserted;
    return {
      ok: true,
      data: {
        sender: toVerified(winner.data),
        changed: winner.data.address.toLowerCase() !== checked.value.toLowerCase(),
      },
    };
  }

  return { ok: true, data: { sender: toVerified(inserted.data), changed: false } };
}
