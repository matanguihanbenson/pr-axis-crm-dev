import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { MailRow } from "@/lib/db/mail";
import {
  HELD_MAIL_PAGE_SIZE,
  heldKindLabel,
  heldReasonText,
} from "@/lib/mail/held";
import { query, queryPage, type Result } from "./result";

/**
 * The held-mail screen reads one business's held rows. A waiting row is a held
 * row with no close state; a closed row is one the owner closed or sent on a
 * retry. Every read and write is scoped to the session's own tenant, and the
 * body is plain text all the way to the screen.
 */

export type HeldMailView = "waiting" | "closed";
export type HeldMailStatus = "waiting" | "sending" | "closed" | "sent";

export type HeldMailItem = {
  id: string;
  status: HeldMailStatus;
  heldAt: string;
  handledAt: string | null;
  reason: string | null;
  reasonText: string;
  recipient: string;
  sender: string;
  subject: string;
  kind: "incoming" | "reply";
  kindLabel: string;
};

export type HeldMailPage = {
  view: HeldMailView;
  items: HeldMailItem[];
  page: number;
  pages: number;
  total: number;
  waitingCount: number;
  oldestHeldAt: string | null;
};

export type HeldMailFullRow = MailRow & {
  closed_at: string | null;
  closed_by: string | null;
  claimed_at: string | null;
  claimed_by: string | null;
  resolution: string | null;
};

export type HeldMailBody = {
  id: string;
  status: HeldMailStatus;
  heldAt: string;
  handledAt: string | null;
  reasonText: string;
  recipient: string;
  sender: string;
  subject: string;
  kind: "incoming" | "reply";
  kindLabel: string;
  bodyText: string;
};

const LIST_COLUMNS = "id, address, sender, subject, state, held_reason, received_at, closed_at, resolution";

type HeldMailListRow = {
  id: string;
  address: string;
  sender: string;
  subject: string;
  state: MailRow["state"];
  held_reason: string | null;
  received_at: string;
  closed_at: string | null;
  resolution: string | null;
};

function statusOf(
  row: Pick<HeldMailListRow, "state" | "closed_at" | "resolution">,
): HeldMailStatus {
  if (row.state === "sending") return "sending";
  if (row.resolution === "sent") return "sent";
  if (row.resolution === "closed" || row.closed_at !== null) return "closed";
  return "waiting";
}

function toItem(row: HeldMailListRow): HeldMailItem {
  return {
    id: row.id,
    status: statusOf(row),
    heldAt: row.received_at,
    handledAt: row.closed_at,
    reason: row.held_reason,
    reasonText: heldReasonText(row.held_reason),
    recipient: row.address,
    sender: row.sender,
    subject: row.subject,
    kind: heldKindLabel(row.address) === "Reply" ? "reply" : "incoming",
    kindLabel: heldKindLabel(row.address),
  };
}

/**
 * One page of held mail, 25 rows at a time, newest first. The waiting view
 * leaves out every row that was closed or sent; the closed view lists both
 * handled outcomes.
 */
export async function listHeldMailPage(
  admin: SupabaseClient,
  input: { tenantId: string; view: HeldMailView; page: number },
): Promise<Result<HeldMailPage>> {
  const view = input.view === "closed" ? "closed" : "waiting";
  const page = Number.isFinite(input.page) ? Math.max(1, Math.trunc(input.page)) : 1;
  const start = (page - 1) * HELD_MAIL_PAGE_SIZE;
  const end = start + HELD_MAIL_PAGE_SIZE - 1;

  const pageQuery = () =>
    queryPage<HeldMailListRow>(() => {
      const base = admin
        .from("mail_messages")
        .select(LIST_COLUMNS, { count: "exact" })
        .eq("tenant_id", input.tenantId);
      const filtered =
        view === "closed"
          ? base.in("resolution", ["closed", "sent"]).not("closed_at", "is", null)
          : base.in("state", ["held", "sending"]).is("closed_at", null);
      return filtered
        .order("received_at", { ascending: false })
        .order("id", { ascending: false })
        .range(start, end);
    });

  const waitingCount = await query<number>(async () => {
    const { count, error } = await admin
      .from("mail_messages")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", input.tenantId)
      .in("state", ["held", "sending"])
      .is("closed_at", null);
    return { data: error ? null : (count ?? 0), error };
  });
  if (!waitingCount.ok) return waitingCount;

  const oldest = await query<{ received_at: string } | null>(() =>
    admin
      .from("mail_messages")
      .select("received_at")
      .eq("tenant_id", input.tenantId)
      .in("state", ["held", "sending"])
      .is("closed_at", null)
      .order("received_at", { ascending: true })
      .order("id", { ascending: true })
      .limit(1)
      .maybeSingle<{ received_at: string }>(),
  );
  if (!oldest.ok) return oldest;

  const rows = await pageQuery();
  if (!rows.ok) return rows;

  return {
    ok: true,
    data: {
      view,
      items: rows.data.rows.map(toItem),
      page,
      pages: Math.max(1, Math.ceil(rows.data.total / HELD_MAIL_PAGE_SIZE)),
      total: rows.data.total,
      waitingCount: waitingCount.data,
      oldestHeldAt: oldest.data?.received_at ?? null,
    },
  };
}

/** One held-origin row of this tenant, for the two state-changing actions. */
export async function getHeldMailRecord(
  admin: SupabaseClient,
  input: { tenantId: string; messageId: string },
): Promise<Result<HeldMailFullRow | null>> {
  return query<HeldMailFullRow | null>(() =>
    admin
      .from("mail_messages")
      .select("*")
      .eq("tenant_id", input.tenantId)
      .eq("id", input.messageId)
      .maybeSingle<HeldMailFullRow>(),
  );
}

/** The stored mail as text for the See the mail dialog; only held-origin rows. */
export async function getHeldMailBody(
  admin: SupabaseClient,
  input: { tenantId: string; messageId: string },
): Promise<Result<HeldMailBody | null>> {
  const found = await getHeldMailRecord(admin, input);
  if (!found.ok) return found;
  const row = found.data;
  if (!row) return { ok: true, data: null };
  if (
    row.state !== "held" &&
    row.state !== "sending" &&
    row.resolution !== "closed" &&
    row.resolution !== "sent"
  ) {
    return { ok: true, data: null };
  }
  const status = statusOf({ state: row.state, closed_at: row.closed_at, resolution: row.resolution });
  return {
    ok: true,
    data: {
      id: row.id,
      status,
      heldAt: row.received_at,
      handledAt: row.closed_at,
      reasonText: heldReasonText(row.held_reason),
      recipient: row.address,
      sender: row.sender,
      subject: row.subject,
      kind: heldKindLabel(row.address) === "Reply" ? "reply" : "incoming",
      kindLabel: heldKindLabel(row.address),
      bodyText: row.body_text,
    },
  };
}

/**
 * After a retry sends, the row leaves Waiting and appears in Closed as sent.
 * The state check in the same update stops a second press from writing again.
 */
export async function markHeldMailSent(
  admin: SupabaseClient,
  input: { tenantId: string; messageId: string; closedBy: string | null; at?: string },
): Promise<Result<boolean>> {
  const updated = await query<{ id: string }[]>(() =>
    admin
      .from("mail_messages")
      .update({
        state: "forwarded",
        closed_at: input.at ?? new Date().toISOString(),
        closed_by: input.closedBy,
        resolution: "sent",
      })
      .eq("tenant_id", input.tenantId)
      .eq("id", input.messageId)
      .eq("state", "sending")
      .eq("claimed_by", input.closedBy)
      .is("closed_at", null)
      .select("id"),
  );
  if (!updated.ok) return updated;
  return { ok: true, data: updated.data.length === 1 };
}

export type ClaimHeldMailResult =
  | "claimed"
  | "sending"
  | "closed"
  | "gone"
  | "missing"
  | "unchanged";

/** One atomic claim, scoped to the caller's own open held row. */
export async function claimHeldMailRow(
  admin: SupabaseClient,
  input: { tenantId: string; messageId: string; claimedBy: string },
): Promise<Result<ClaimHeldMailResult>> {
  const claimed = await query<{ result: string } | null>(() =>
    admin
      .rpc("claim_held_mail", {
        p_tenant_id: input.tenantId,
        p_message_id: input.messageId,
        p_claimed_by: input.claimedBy,
      })
      .maybeSingle<{ result: string }>(),
  );
  if (!claimed.ok) return claimed;
  const value = claimed.data?.result;
  if (
    value === "claimed" ||
    value === "sending" ||
    value === "closed" ||
    value === "gone" ||
    value === "missing" ||
    value === "unchanged"
  ) {
    return { ok: true, data: value };
  }
  return { ok: true, data: "unchanged" };
}

/** Put a failed claim back in held with the reason, so a real retry can send. */
export async function releaseHeldMailClaim(
  admin: SupabaseClient,
  input: { tenantId: string; messageId: string; claimedBy: string; reason: string },
): Promise<Result<boolean>> {
  return query<boolean>(() =>
    admin.rpc("release_held_mail", {
      p_tenant_id: input.tenantId,
      p_message_id: input.messageId,
      p_claimed_by: input.claimedBy,
      p_reason: input.reason,
    }),
  );
}

export type CloseHeldMailResult =
  | "closed"
  | "already_closed"
  | "already_gone"
  | "sending"
  | "missing"
  | "unchanged";

/** One atomic close, scoped to the caller's own open held row. */
export async function closeHeldMailRow(
  admin: SupabaseClient,
  input: { tenantId: string; messageId: string; closedBy: string | null },
): Promise<Result<CloseHeldMailResult>> {
  const closed = await query<{ result: string } | null>(() =>
    admin
      .rpc("close_held_mail", {
        p_tenant_id: input.tenantId,
        p_message_id: input.messageId,
        p_closed_by: input.closedBy,
      })
      .maybeSingle<{ result: string }>(),
  );
  if (!closed.ok) return closed;
  const value = closed.data?.result;
  if (
    value === "closed" ||
    value === "already_closed" ||
    value === "already_gone" ||
    value === "sending" ||
    value === "missing" ||
    value === "unchanged"
  ) {
    return { ok: true, data: value };
  }
  return { ok: true, data: "unchanged" };
}
