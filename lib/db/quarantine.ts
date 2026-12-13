import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  quarantineReasonFor,
  quarantineReasonText,
  type QuarantineReason,
} from "@/lib/mail/quarantine";
import { query, type Result } from "./result";

/**
 * The quarantine data a screen reads (T-108). The screen is not built here.
 * Every read is per tenant, newest first, and paged; the close is one atomic
 * statement that can only touch the caller's own open row.
 */

export type QuarantineCursor = { receivedAt: string; id: string };

export type QuarantineItem = {
  id: string;
  state: "quarantined" | "refused" | "unverified";
  receivedAt: string;
  sender: string;
  subject: string;
  reason: QuarantineReason;
  reasonText: string;
  senderChanged: boolean;
};

export type QuarantinePage = {
  items: QuarantineItem[];
  nextCursor: QuarantineCursor | null;
};

export type QuarantineQuery = {
  tenantId: string;
  limit?: number;
  cursor?: QuarantineCursor | null;
};

export type SenderChangedItem = {
  id: string;
  receivedAt: string;
  sender: string;
  subject: string;
  threadKey: string;
  verifiedAddress: string | null;
};

export type SenderChangedPage = {
  items: SenderChangedItem[];
  nextCursor: QuarantineCursor | null;
};

export type QuarantineResolution = "spam" | "wanted";

const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 50;

const MESSAGE_COLUMNS =
  "id, state, received_at, sender, subject, refusal_reason, mail_check, sender_changed, thread_key";

type MessageRow = {
  id: string;
  state: "quarantined" | "refused" | "unverified";
  received_at: string;
  sender: string;
  subject: string;
  refusal_reason: string | null;
  mail_check: Record<string, unknown> | null;
  sender_changed: boolean;
  thread_key: string;
};

function pageSize(limit: number | undefined): number {
  if (limit === undefined) return DEFAULT_LIMIT;
  return Math.min(Math.max(Math.trunc(limit), 1), MAX_LIMIT);
}

function cursorFilter(cursor: QuarantineCursor | null | undefined): string | null {
  if (!cursor) return null;
  return `received_at.lt.${cursor.receivedAt},and(received_at.eq.${cursor.receivedAt},id.lt.${cursor.id})`;
}

export async function listQuarantinePage(
  admin: SupabaseClient,
  input: QuarantineQuery,
): Promise<Result<QuarantinePage>> {
  const limit = pageSize(input.limit);
  const filter = cursorFilter(input.cursor);

  const found = await query<MessageRow[]>(() => {
    const base = admin
      .from("mail_messages")
      .select(MESSAGE_COLUMNS)
      .eq("tenant_id", input.tenantId)
      .in("state", ["quarantined", "refused", "unverified"])
      .is("closed_at", null)
      .order("received_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(limit + 1);
    return filter ? base.or(filter) : base;
  });
  if (!found.ok) return found;

  const hasMore = found.data.length > limit;
  const page = found.data.slice(0, limit);
  const last = page.at(-1);

  return {
    ok: true,
    data: {
      items: page.map((row) => {
        const reason = quarantineReasonFor(row);
        return {
          id: row.id,
          state: row.state,
          receivedAt: row.received_at,
          sender: row.sender,
          subject: row.subject,
          reason,
          reasonText: quarantineReasonText(reason),
          senderChanged: row.sender_changed,
        };
      }),
      nextCursor:
        hasMore && last ? { receivedAt: last.received_at, id: last.id } : null,
    },
  };
}

/**
 * The messages that came from a new address on an existing thread, so a screen
 * can put "This came from a new address" beside them. The stored verified
 * address is read for the page's threads in one query.
 */
export async function listSenderChangedPage(
  admin: SupabaseClient,
  input: QuarantineQuery,
): Promise<Result<SenderChangedPage>> {
  const limit = pageSize(input.limit);
  const filter = cursorFilter(input.cursor);

  const found = await query<MessageRow[]>(() => {
    const base = admin
      .from("mail_messages")
      .select(MESSAGE_COLUMNS)
      .eq("tenant_id", input.tenantId)
      .eq("sender_changed", true)
      .is("closed_at", null)
      .order("received_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(limit + 1);
    return filter ? base.or(filter) : base;
  });
  if (!found.ok) return found;

  const hasMore = found.data.length > limit;
  const page = found.data.slice(0, limit);
  const last = page.at(-1);
  const threads = [...new Set(page.map((row) => row.thread_key).filter((key) => key !== ""))];

  const addresses = new Map<string, string>();
  if (threads.length > 0) {
    const senders = await query<{ thread_key: string; address: string }[]>(() =>
      admin
        .from("mail_thread_senders")
        .select("thread_key, address")
        .eq("tenant_id", input.tenantId)
        .in("thread_key", threads),
    );
    if (!senders.ok) return senders;
    for (const sender of senders.data) addresses.set(sender.thread_key, sender.address);
  }

  return {
    ok: true,
    data: {
      items: page.map((row) => ({
        id: row.id,
        receivedAt: row.received_at,
        sender: row.sender,
        subject: row.subject,
        threadKey: row.thread_key,
        verifiedAddress: addresses.get(row.thread_key) ?? null,
      })),
      nextCursor:
        hasMore && last ? { receivedAt: last.received_at, id: last.id } : null,
    },
  };
}

/**
 * Close one open quarantine row as spam or as wanted. The database checks the
 * tenant and the open state in the same statement, so another tenant's id
 * closes nothing.
 */
export async function closeQuarantineRow(
  admin: SupabaseClient,
  input: {
    tenantId: string;
    messageId: string;
    resolution: QuarantineResolution;
    closedBy: string | null;
  },
): Promise<Result<boolean>> {
  const closed = await query<{ closed_id: string | null } | null>(() =>
    admin
      .rpc("close_quarantine_row", {
        p_tenant_id: input.tenantId,
        p_message_id: input.messageId,
        p_resolution: input.resolution,
        p_closed_by: input.closedBy,
      })
      .maybeSingle<{ closed_id: string | null }>(),
  );
  if (!closed.ok) return closed;
  return { ok: true, data: closed.data?.closed_id !== null && closed.data?.closed_id !== undefined };
}
