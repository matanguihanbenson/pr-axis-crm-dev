import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  INVOICE_STATE_TONE,
  invoiceMoneyWords,
  invoiceOverdueWords,
} from "@/lib/invoice-words";
import type { TimelineEntry, TimelineTone } from "@/lib/timeline";
import { workWords } from "@/lib/visit-words";
import { visitStatusWords, type Visit } from "./contact-visits";
import { getCustomerInvoice, type CustomerInvoiceDetail } from "./customer-invoices";
import { getCustomerInvoiceForSend } from "./customer-invoice-links";
import { query, type Result } from "./result";

export type InvoiceRow = {
  detail: CustomerInvoiceDetail;
  token: string | null;
};

export type EmailRow = {
  id: string;
  subject: string | null;
  workflow: string | null;
  status: string;
  sent_at: string | null;
  created_at: string;
};

export type HeldRow = {
  id: string;
  address: string;
  subject: string;
  state: string;
  resolution: string | null;
  received_at: string;
  closed_at: string | null;
};

export type StageEventRow = {
  id: string;
  opportunity_id: string;
  from_stage_id: string | null;
  to_stage_id: string | null;
  moved_at: string;
};

export type InvoiceScope = {
  contactId?: string | null;
  companyId?: string | null;
};

export async function readInvoices(
  supabase: SupabaseClient,
  tenantId: string,
  scope: InvoiceScope,
  today: string,
): Promise<Result<InvoiceRow[]>> {
  const contactId = scope.contactId ?? null;
  const companyId = scope.companyId ?? null;
  if (!contactId && !companyId) return { ok: true, data: [] };

  // The invoice helpers read one invoice by id and have no contact or company
  // filter, so this lookup selects only the ids; every amount, state, date and
  // token comes from the existing invoice helpers.
  const ids = await query<Array<{ id: string }>>(() => {
    let request = supabase
      .from("customer_invoices")
      .select("id")
      .eq("tenant_id", tenantId);
    if (contactId && companyId) {
      request = request.or(`contact_id.eq.${contactId},company_id.eq.${companyId}`);
    } else if (contactId) {
      request = request.eq("contact_id", contactId);
    } else {
      request = request.eq("company_id", companyId);
    }
    return request
      .order("updated_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(500);
  });
  if (!ids.ok) return ids;
  if (ids.data.length === 0) return { ok: true, data: [] };

  const details = await Promise.all(
    ids.data.map((row) => getCustomerInvoice(supabase, tenantId, row.id, today)),
  );
  const rows: CustomerInvoiceDetail[] = [];
  for (const result of details) {
    if (!result.ok) return { ok: false, error: result.error };
    if (result.data) rows.push(result.data);
  }

  const tokenById = new Map<string, string | null>();
  for (const detail of rows) {
    if (detail.state !== "sent" && detail.state !== "paid") {
      tokenById.set(detail.id, null);
      continue;
    }
    const sent = await getCustomerInvoiceForSend(supabase, tenantId, detail.id);
    if (!sent.ok) return { ok: false, error: sent.error };
    tokenById.set(detail.id, sent.data?.token ?? null);
  }

  return {
    ok: true,
    data: rows.map((detail) => ({ detail, token: tokenById.get(detail.id) ?? null })),
  };
}

export async function readStageEvents(
  supabase: SupabaseClient,
  tenantId: string,
  scope: { contactId?: string; opportunityId?: string },
  limit: number,
): Promise<Result<StageEventRow[]>> {
  return query<StageEventRow[]>(() => {
    let request = supabase
      .from("opportunity_stage_events")
      .select("id, opportunity_id, from_stage_id, to_stage_id, moved_at")
      .eq("tenant_id", tenantId);
    if (scope.opportunityId) request = request.eq("opportunity_id", scope.opportunityId);
    if (scope.contactId) request = request.eq("contact_id", scope.contactId);
    return request
      .order("moved_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(limit);
  });
}

export async function readEmailRows(
  supabase: SupabaseClient,
  tenantId: string,
  contactId: string,
  limit: number,
): Promise<Result<EmailRow[]>> {
  return query<EmailRow[]>(() =>
    supabase
      .from("messages")
      .select("id, subject, workflow, status, sent_at, created_at")
      .eq("tenant_id", tenantId)
      .eq("contact_id", contactId)
      .eq("channel", "email")
      .eq("direction", "outbound")
      .eq("is_test", false)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(limit),
  );
}

export async function readHeldRows(
  supabase: SupabaseClient,
  tenantId: string,
  email: string,
  limit: number,
): Promise<Result<HeldRow[]>> {
  return query<HeldRow[]>(() =>
    supabase
      .from("mail_messages")
      .select("id, address, subject, state, resolution, received_at, closed_at")
      .eq("tenant_id", tenantId)
      .ilike("address", email)
      .order("received_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(limit),
  );
}

export function visitTone(status: string): TimelineTone {
  if (status === "completed" || status === "confirmed") return "ok";
  if (status === "cancelled" || status === "no_show") return "danger";
  return "neutral";
}

export function emailState(status: string): { word: string; tone: TimelineTone; failed: boolean } {
  switch (status) {
    case "sent":
    case "delivered":
      return { word: "Sent", tone: "ok", failed: false };
    case "opened":
      return { word: "Opened", tone: "ok", failed: false };
    case "failed":
    case "bounced":
      return { word: "Failed", tone: "danger", failed: true };
    case "queued":
      return { word: "Sending", tone: "warn", failed: false };
    default:
      return { word: "Sent", tone: "ok", failed: false };
  }
}

export function heldState(row: HeldRow): { word: string; tone: TimelineTone; failed: boolean } {
  if (!row.closed_at && (row.state === "held" || row.state === "sending")) {
    return { word: "Held", tone: "warn", failed: false };
  }
  if (row.resolution === "released" || row.resolution === "sent") {
    return { word: "Sent", tone: "ok", failed: false };
  }
  if (row.resolution === "deleted" || row.resolution === "closed") {
    return { word: "Failed", tone: "danger", failed: true };
  }
  if (row.state === "forwarded") return { word: "Sent", tone: "ok", failed: false };
  return { word: "Failed", tone: "danger", failed: true };
}

export function invoiceStateWord(detail: CustomerInvoiceDetail): {
  stateWord: string;
  overdue: boolean;
  at: string;
  detailText: string;
} {
  const overdue = detail.state === "sent" && detail.pastDue && detail.owedCents > 0;
  const stateWord = overdue
    ? "Overdue"
    : detail.state === "sent"
      ? "Sent"
      : detail.state === "paid"
        ? "Paid"
        : detail.state === "draft"
          ? "Draft"
          : "Void";
  const at =
    detail.state === "paid"
      ? detail.paidAt ?? detail.createdAt
      : detail.state === "sent"
        ? detail.sentAt ?? detail.createdAt
        : detail.state === "void"
          ? detail.voidedAt ?? detail.createdAt
          : detail.createdAt;
  const detailText =
    detail.state === "paid"
      ? `${invoiceMoneyWords(detail.totalCents, detail.currency)} paid`
      : overdue
        ? `${invoiceMoneyWords(detail.owedCents, detail.currency)} owed · ${invoiceOverdueWords(detail.overdueDays ?? 0)}`
        : detail.state === "sent"
          ? detail.owedCents > 0
            ? `${invoiceMoneyWords(detail.owedCents, detail.currency)} owed`
            : "Paid in full"
          : detail.state === "draft"
            ? `${invoiceMoneyWords(detail.totalCents, detail.currency)} total · Not sent yet`
            : `${invoiceMoneyWords(detail.totalCents, detail.currency)} total · Cancelled`;
  return { stateWord, overdue, at, detailText };
}

export function invoiceEntry(detail: CustomerInvoiceDetail, token: string | null): TimelineEntry {
  const state = invoiceStateWord(detail);
  return {
    key: `invoice-${detail.id}`,
    kind: "invoice",
    at: state.at,
    title: `Invoice ${detail.number} ${state.stateWord.toLowerCase()}`,
    detail: state.detailText,
    state: state.stateWord,
    tone: state.overdue ? "danger" : INVOICE_STATE_TONE[detail.state],
    href: `/invoices/${detail.id}`,
    secondaryHref:
      detail.sentAt && token
        ? { href: `/i/${token}`, label: "Customer link" }
        : null,
    failed: false,
  };
}

export function paymentEntries(detail: CustomerInvoiceDetail): TimelineEntry[] {
  return detail.payments.map((payment) => ({
    key: `payment-${detail.id}-${payment.id}`,
    kind: "payment" as const,
    at: payment.createdAt,
    title: `Payment on invoice ${detail.number}`,
    detail: `${invoiceMoneyWords(payment.amountCents, detail.currency)} · ${payment.methodWords}`,
    state: "Paid",
    tone: "ok" as const,
    href: `/invoices/${detail.id}`,
    secondaryHref: null,
    failed: false,
  }));
}

export function buildEmailEntries({
  emailRows,
  heldRows,
  contactId,
  contactEmail,
  matches,
}: {
  emailRows: EmailRow[];
  heldRows: HeldRow[];
  contactId: string;
  contactEmail: string;
  matches?: (text: string) => boolean;
}): TimelineEntry[] {
  const entries: TimelineEntry[] = [];
  const matchesText = (text: string) => (matches ? matches(text) : true);
  const matchedHeld = heldRows.filter(
    (row) =>
      contactEmail &&
      row.address.trim().toLowerCase() === contactEmail.toLowerCase() &&
      matchesText(row.subject),
  );
  const heldSubjects = new Set(
    matchedHeld.map((row) => row.subject.trim().toLowerCase()).filter(Boolean),
  );
  for (const row of matchedHeld) {
    const state = heldState(row);
    entries.push({
      key: `held-${row.id}`,
      kind: "email",
      at: row.received_at,
      title: `Email: ${row.subject.trim() || "No subject"}`,
      detail: null,
      state: state.word,
      tone: state.tone,
      href: "/held-mail",
      secondaryHref: null,
      failed: state.failed,
    });
  }
  for (const row of emailRows) {
    const subject = row.subject?.trim() || row.workflow?.trim() || "Email";
    if (heldSubjects.has(subject.toLowerCase())) continue;
    if (!matchesText(`${row.subject ?? ""} ${row.workflow ?? ""}`.toLowerCase())) continue;
    const state = emailState(row.status);
    entries.push({
      key: `email-${row.id}`,
      kind: "email",
      at: row.sent_at ?? row.created_at,
      title: `Email: ${subject}`,
      detail: null,
      state: state.word,
      tone: state.tone,
      href: `/messages?c=${contactId}`,
      secondaryHref: null,
      failed: state.failed,
    });
  }
  return entries;
}

export function buildVisitData(
  visits: Visit[],
  {
    now,
    hrefFor,
    workWord,
  }: {
    now: Date;
    hrefFor: (id: string) => string;
    workWord?: unknown;
  },
): {
  nextVisitRow: {
    id: string;
    startsAt: string;
    serviceName: string | null;
    title: string;
    status: string;
  } | null;
  entries: TimelineEntry[];
} {
  const label = workWords(workWord).one;
  const upcoming = visits
    .filter(
      (visit) =>
        !visit.cancelled &&
        (visit.status === "booked" || visit.status === "confirmed") &&
        new Date(visit.startsAt).getTime() > now.getTime(),
    )
    .sort(
      (left, right) => new Date(left.startsAt).getTime() - new Date(right.startsAt).getTime(),
    );
  const next = upcoming[0] ?? null;
  const nextVisitRow = next
    ? {
        id: next.id,
        startsAt: next.startsAt,
        serviceName: next.serviceName,
        title: next.title,
        status: next.status,
      }
    : null;
  const past = visits.filter((visit) => new Date(visit.startsAt).getTime() <= now.getTime());
  const rows = next && !past.some((visit) => visit.id === next.id) ? [...past, next] : past;
  const entries: TimelineEntry[] = rows.map((visit) => ({
    key: `visit-${visit.id}`,
    kind: "visit",
    at: visit.startsAt,
    title: `${label}: ${visit.serviceName ?? visit.title}`,
    detail: visit.staffName ? `Handled by ${visit.staffName}` : null,
    state: visitStatusWords(visit.status),
    tone: visitTone(visit.status),
    href: hrefFor(visit.id),
    secondaryHref: null,
    failed: visit.cancelled || visit.status === "no_show",
  }));
  return { nextVisitRow, entries };
}
