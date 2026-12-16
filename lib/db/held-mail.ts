import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { MailRow } from "@/lib/db/mail";
import {
  HELD_MAIL_PAGE_SIZE,
  heldKindLabel,
  heldMailKind,
  heldReasonText,
} from "@/lib/mail/held";
import { query, queryPage, type Result } from "./result";

/**
 * The held-messages screen reads one business's held rows. A waiting row is a
 * held row with no close state; a handled row is one the owner released or
 * deleted. Every read and write is scoped to the session's own tenant, and the
 * body is plain text all the way to the screen.
 */

export type HeldMailView = "waiting" | "closed";
export type HeldMailStatus = "waiting" | "sending" | "released" | "deleted";

export type HeldMailItem = {
  id: string;
  status: HeldMailStatus;
  heldAt: string;
  handledAt: string | null;
  reason: string | null;
  reasonText: string;
  recipient: string;
  recipientName: string | null;
  recipientLabel: string;
  sender: string;
  subject: string;
  kind: "incoming" | "reply";
  kindLabel: string;
  bodyText: string;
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

export type HeldMailFullRow = MailRow & {
  closed_at: string | null;
  closed_by: string | null;
  claimed_at: string | null;
  claimed_by: string | null;
  resolution: string | null;
};

const LIST_COLUMNS =
  "id, address, sender, subject, body_text, state, held_reason, received_at, closed_at, resolution";

type HeldMailListRow = {
  id: string;
  address: string;
  sender: string;
  subject: string;
  body_text: string;
  state: MailRow["state"];
  held_reason: string | null;
  received_at: string;
  closed_at: string | null;
  resolution: string | null;
};

function statusOf(
  row: Pick<HeldMailListRow, "state" | "closed_at" | "resolution">,
): HeldMailStatus {
  if (row.state === "sending" && row.closed_at === null) return "sending";
  if (row.resolution === "deleted" || row.resolution === "closed") return "deleted";
  if (row.resolution === "released" || row.resolution === "sent") return "released";
  if (row.closed_at !== null) return "deleted";
  return "waiting";
}

function toItem(row: HeldMailListRow, namesByEmail: Map<string, string>): HeldMailItem {
  const recipientName = namesByEmail.get(row.address.trim().toLowerCase()) ?? null;
  return {
    id: row.id,
    status: statusOf(row),
    heldAt: row.received_at,
    handledAt: row.closed_at,
    reason: row.held_reason,
    reasonText: heldReasonText(row.held_reason),
    recipient: row.address,
    recipientName,
    recipientLabel: recipientName ?? row.address,
    sender: row.sender,
    subject: row.subject,
    kind: heldMailKind(row.address),
    kindLabel: heldKindLabel(row.address),
    bodyText: row.body_text,
  };
}

/**
 * One page of held messages, 25 rows at a time, newest first. The waiting view
 * leaves out every row that was released or deleted; the handled view lists
 * both outcomes, kept for the audit trail.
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
          ? base.in("resolution", ["deleted", "released", "closed", "sent"]).not("closed_at", "is", null)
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

  const emails = [...new Set(rows.data.rows.map((row) => row.address.trim()).filter(Boolean))];
  const namesByEmail = new Map<string, string>();
  if (emails.length > 0) {
    const contacts = await query<{ email: string; name: string }[]>(() =>
      admin
        .from("contacts")
        .select("email, name")
        .eq("tenant_id", input.tenantId)
        .is("deleted_at", null)
        .in("email", emails),
    );
    if (contacts.ok) {
      for (const contact of contacts.data) {
        if (contact.email && contact.name) {
          namesByEmail.set(contact.email.trim().toLowerCase(), contact.name);
        }
      }
    }
  }

  return {
    ok: true,
    data: {
      view,
      items: rows.data.rows.map((row) => toItem(row, namesByEmail)),
      page,
      pages: Math.max(1, Math.ceil(rows.data.total / HELD_MAIL_PAGE_SIZE)),
      total: rows.data.total,
      waitingCount: waitingCount.data,
      oldestHeldAt: oldest.data?.received_at ?? null,
    },
  };
}

/** One held-origin row of this tenant, for the state-changing actions. */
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

/** The stored body as text, limited to held-origin rows for this tenant. */
export async function getHeldMailBody(
  admin: SupabaseClient,
  input: { tenantId: string; messageId: string },
): Promise<Result<HeldMailBody | null>> {
  const found = await getHeldMailRecord(admin, input);
  if (!found.ok) return found;
  const row = found.data;
  if (
    !row ||
    (row.state !== "held" &&
      row.state !== "sending" &&
      row.resolution !== "closed" &&
      row.resolution !== "sent" &&
      row.resolution !== "released" &&
      row.resolution !== "deleted")
  ) {
    return { ok: true, data: null };
  }
  return {
    ok: true,
    data: {
      id: row.id,
      status: statusOf({ state: row.state, closed_at: row.closed_at, resolution: row.resolution }),
      heldAt: row.received_at,
      handledAt: row.closed_at,
      reasonText: heldReasonText(row.held_reason),
      recipient: row.address,
      sender: row.sender,
      subject: row.subject,
      kind: heldMailKind(row.address),
      kindLabel: heldKindLabel(row.address),
      bodyText: row.body_text,
    },
  };
}

/**
 * After a release sends, the row leaves Waiting and appears in Handled as
 * released. The state check in the same update stops a second press from
 * writing again.
 */
export async function markHeldMailSent(
  admin: SupabaseClient,
  input: { tenantId: string; messageId: string; sentBy: string | null; at?: string },
): Promise<Result<boolean>> {
  const updated = await query<{ id: string }[]>(() =>
    admin
      .from("mail_messages")
      .update({
        state: "forwarded",
        closed_at: input.at ?? new Date().toISOString(),
        closed_by: input.sentBy,
        resolution: "sent",
      })
      .eq("tenant_id", input.tenantId)
      .eq("id", input.messageId)
      .eq("state", "sending")
      .eq("claimed_by", input.sentBy)
      .is("closed_at", null)
      .select("id"),
  );
  if (!updated.ok) return updated;
  return { ok: true, data: updated.data.length === 1 };
}

export type ClaimHeldMailResult =
  | "claimed"
  | "sending"
  | "deleted"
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
    value === "deleted" ||
    value === "gone" ||
    value === "missing" ||
    value === "unchanged"
  ) {
    return { ok: true, data: value };
  }
  return { ok: true, data: "unchanged" };
}

/** Put a failed claim back in held with the reason, so a later release can send. */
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

export type DeleteHeldMailResult =
  | "deleted"
  | "already_deleted"
  | "already_gone"
  | "sending"
  | "missing"
  | "unchanged";

/** One atomic delete, scoped to the caller's own open held row. Keeps the row. */
export async function deleteHeldMailRow(
  admin: SupabaseClient,
  input: { tenantId: string; messageId: string; deletedBy: string | null },
): Promise<Result<DeleteHeldMailResult>> {
  const deleted = await query<{ result: string } | null>(() =>
    admin
      .rpc("delete_held_mail", {
        p_tenant_id: input.tenantId,
        p_message_id: input.messageId,
        p_deleted_by: input.deletedBy,
      })
      .maybeSingle<{ result: string }>(),
  );
  if (!deleted.ok) return deleted;
  const value = deleted.data?.result;
  if (
    value === "deleted" ||
    value === "already_deleted" ||
    value === "already_gone" ||
    value === "sending" ||
    value === "missing" ||
    value === "unchanged"
  ) {
    return { ok: true, data: value };
  }
  return { ok: true, data: "unchanged" };
}

/** Keep the screen's close action on the current delete RPC and audit trail. */
export async function closeHeldMailRow(
  admin: SupabaseClient,
  input: { tenantId: string; messageId: string; closedBy: string | null },
): Promise<Result<DeleteHeldMailResult>> {
  return deleteHeldMailRow(admin, {
    tenantId: input.tenantId,
    messageId: input.messageId,
    deletedBy: input.closedBy,
  });
}
