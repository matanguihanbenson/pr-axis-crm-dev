import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  INVOICE_STATE_TONE,
  invoiceMoneyWords,
  invoiceOverdueWords,
} from "@/lib/invoice-words";
import { formatMoney } from "@/lib/utils/money";
import { workWords } from "@/lib/visit-words";
import { getContactVisits, visitStatusWords } from "./contact-visits";
import { getCustomerInvoice, type CustomerInvoiceDetail } from "./customer-invoices";
import { getCustomerInvoiceForSend } from "./customer-invoice-links";
import { previewOf, untilWords } from "./contact-page";
import { getContact } from "./contacts";
import { listContactOpportunities } from "./opportunities";
import { query, type Result } from "./result";
import { todayIn } from "./quotes";

export const CONTACT_TIMELINE_PAGE_SIZE = 20;
export const CONTACT_TIMELINE_MAX_PAGE = 100;
export const CONTACT_TIMELINE_EMPTY = "Nothing has happened with this contact yet.";

export type ContactTimelineKind = "note" | "visit" | "invoice" | "email" | "deal" | "pipeline";
export type ContactTimelineTone = "neutral" | "ok" | "warn" | "danger";

export type ContactTimelineEntry = {
  key: string;
  kind: ContactTimelineKind;
  at: string;
  title: string;
  detail: string | null;
  state: string | null;
  tone: ContactTimelineTone;
  href: string;
  secondaryHref: { href: string; label: string } | null;
  failed: boolean;
};

export type ContactTimelineFeatures = {
  hasMessages?: boolean;
  hasPipeline?: boolean;
  hasCalendar?: boolean;
  hasQuotes?: boolean;
};

export type ContactTimelineMoney = { currency: string; cents: number };

export type ContactTimelineActions = {
  nextVisit: {
    id: string;
    until: string;
    service: string;
    statusWords: string;
    href: string;
  } | null;
  visitsHref: string | null;
  openInvoiceCount: number;
  openOwed: ContactTimelineMoney[];
  overdueCount: number;
  overdueOwed: ContactTimelineMoney[];
  invoicesHref: string | null;
};

export type ContactTimelineData = {
  contact: { id: string; name: string };
  entries: ContactTimelineEntry[];
  hasMore: boolean;
  page: number;
  actions: ContactTimelineActions;
  showVisits: boolean;
  showInvoices: boolean;
};

export type ContactTimelineOptions = {
  limit?: number;
  page?: number;
  timeZone?: string;
  now?: Date;
  today?: string;
  features?: ContactTimelineFeatures;
  bookingDetailsAvailable?: boolean;
  workWord?: unknown;
};

type InvoiceRow = {
  detail: CustomerInvoiceDetail;
  token: string | null;
};

type EmailRow = {
  id: string;
  subject: string | null;
  workflow: string | null;
  status: string;
  sent_at: string | null;
  created_at: string;
};

type HeldRow = {
  id: string;
  address: string;
  subject: string;
  state: string;
  resolution: string | null;
  received_at: string;
  closed_at: string | null;
};

type StageEventRow = {
  id: string;
  opportunity_id: string;
  from_stage_id: string | null;
  to_stage_id: string | null;
  moved_at: string;
};

function moneyMapToRows(map: Map<string, number>): ContactTimelineMoney[] {
  return [...map.entries()]
    .map(([currency, cents]) => ({ currency, cents }))
    .sort((left, right) => left.currency.localeCompare(right.currency));
}

async function readInvoices(
  supabase: SupabaseClient,
  tenantId: string,
  contactId: string,
  today: string,
): Promise<Result<InvoiceRow[]>> {
  // The invoice helpers read one invoice by id and have no contact filter, so
  // this lookup selects only the ids; every amount, state, date and token
  // comes from the existing invoice helpers.
  const ids = await query<Array<{ id: string }>>(() =>
    supabase
      .from("customer_invoices")
      .select("id")
      .eq("tenant_id", tenantId)
      .eq("contact_id", contactId)
      .order("updated_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(500),
  );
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

async function readStageEvents(
  supabase: SupabaseClient,
  tenantId: string,
  contactId: string,
  limit: number,
): Promise<Result<StageEventRow[]>> {
  return query<StageEventRow[]>(() =>
    supabase
      .from("opportunity_stage_events")
      .select("id, opportunity_id, from_stage_id, to_stage_id, moved_at")
      .eq("tenant_id", tenantId)
      .eq("contact_id", contactId)
      .order("moved_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(limit),
  );
}

function visitTone(status: string): ContactTimelineTone {
  if (status === "completed" || status === "confirmed") return "ok";
  if (status === "cancelled" || status === "no_show") return "danger";
  return "neutral";
}

function emailState(status: string): { word: string; tone: ContactTimelineTone; failed: boolean } {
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

function heldState(row: HeldRow): { word: string; tone: ContactTimelineTone; failed: boolean } {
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

export async function getContactTimelinePage(
  supabase: SupabaseClient,
  tenantId: string,
  contactId: string,
  options: ContactTimelineOptions = {},
): Promise<Result<ContactTimelineData | null>> {
  const contactResult = await getContact(supabase, tenantId, contactId);
  if (!contactResult.ok) return contactResult;
  const contact = contactResult.data;
  if (!contact) return { ok: true, data: null };

  const timeZone = options.timeZone ?? "Asia/Manila";
  const now = options.now ?? new Date();
  const today = options.today ?? todayIn(timeZone, now);
  const requestedLimit = Math.trunc(options.limit ?? CONTACT_TIMELINE_PAGE_SIZE);
  const limit = Math.max(1, Math.min(Number.isFinite(requestedLimit) ? requestedLimit : CONTACT_TIMELINE_PAGE_SIZE, 1000));
  const fetchLimit = limit + 1;
  const page = Math.max(1, Math.trunc(options.page ?? 1));
  const features = {
    hasMessages: options.features?.hasMessages ?? false,
    hasPipeline: options.features?.hasPipeline ?? false,
    hasCalendar: options.features?.hasCalendar ?? false,
    hasQuotes: options.features?.hasQuotes ?? false,
  };
  const bookingDetailsAvailable = options.bookingDetailsAvailable ?? false;
  const contactEmail = contact.email?.trim() ?? "";
  const workWord = workWords(options.workWord).one;

  const [visits, deals, stageEvents, emailRows, heldRows, invoiceRows] = await Promise.all([
    features.hasCalendar
      ? getContactVisits(supabase, tenantId, contactId, timeZone, null, now)
      : Promise.resolve({ ok: true as const, data: null }),
    features.hasPipeline
      ? listContactOpportunities(supabase, tenantId, contactId)
      : Promise.resolve({ ok: true as const, data: [] }),
    features.hasPipeline
      ? readStageEvents(supabase, tenantId, contactId, fetchLimit)
      : Promise.resolve({ ok: true as const, data: [] as StageEventRow[] }),
    features.hasMessages
      ? query<EmailRow[]>(() =>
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
            .limit(fetchLimit),
        )
      : Promise.resolve({ ok: true as const, data: [] as EmailRow[] }),
    features.hasMessages && contactEmail
      ? query<HeldRow[]>(() =>
          supabase
            .from("mail_messages")
            .select("id, address, subject, state, resolution, received_at, closed_at")
            .eq("tenant_id", tenantId)
            .ilike("address", contactEmail)
            .order("received_at", { ascending: false })
            .order("id", { ascending: false })
            .limit(fetchLimit),
        )
      : Promise.resolve({ ok: true as const, data: [] as HeldRow[] }),
    features.hasQuotes
      ? readInvoices(supabase, tenantId, contactId, today)
      : Promise.resolve({ ok: true as const, data: [] as InvoiceRow[] }),
  ]);

  if (!visits.ok) return visits;
  if (!deals.ok) return deals;
  if (!stageEvents.ok) return stageEvents;
  if (!emailRows.ok) return emailRows;
  if (!heldRows.ok) return heldRows;
  if (!invoiceRows.ok) return invoiceRows;

  const entries: ContactTimelineEntry[] = [];

  const noteText = contact.notes?.trim();
  if (noteText) {
    entries.push({
      key: `note-${contact.id}`,
      kind: "note",
      at: contact.updated_at || contact.created_at,
      title: `Note: ${previewOf(noteText, 90)}`,
      detail: null,
      state: null,
      tone: "neutral",
      href: `/contacts/${contact.id}`,
      secondaryHref: null,
      failed: false,
    });
  }

  let nextVisitRow: {
    id: string;
    startsAt: string;
    serviceName: string | null;
    title: string;
    status: string;
  } | null = null;
  if (visits.data) {
    const visitHref = (id: string) =>
      bookingDetailsAvailable ? `/booking/details/${id}` : `/contacts/${contactId}?tab=visits`;
    const upcoming = visits.data.visits
      .filter(
        (visit) =>
          !visit.cancelled &&
          (visit.status === "booked" || visit.status === "confirmed") &&
          new Date(visit.startsAt).getTime() > now.getTime(),
      )
      .sort(
        (left, right) =>
          new Date(left.startsAt).getTime() - new Date(right.startsAt).getTime(),
      );
    const next = upcoming[0] ?? null;
    if (next) {
      nextVisitRow = {
        id: next.id,
        startsAt: next.startsAt,
        serviceName: next.serviceName,
        title: next.title,
        status: next.status,
      };
    }
    const past = visits.data.visits.filter(
      (visit) => new Date(visit.startsAt).getTime() <= now.getTime(),
    );
    const rows = next && !past.some((visit) => visit.id === next.id) ? [...past, next] : past;
    for (const visit of rows) {
      entries.push({
        key: `visit-${visit.id}`,
        kind: "visit",
        at: visit.startsAt,
        title: `${workWord}: ${visit.serviceName ?? visit.title}`,
        detail: visit.staffName ? `Handled by ${visit.staffName}` : null,
        state: visitStatusWords(visit.status),
        tone: visitTone(visit.status),
        href: visitHref(visit.id),
        secondaryHref: null,
        failed: visit.cancelled || visit.status === "no_show",
      });
    }
  }

  const openOwed = new Map<string, number>();
  const overdueOwed = new Map<string, number>();
  let openInvoiceCount = 0;
  let overdueCount = 0;
  for (const { detail, token } of invoiceRows.data) {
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

    entries.push({
      key: `invoice-${detail.id}`,
      kind: "invoice",
      at,
      title: `Invoice ${detail.number} ${stateWord.toLowerCase()}`,
      detail: detailText,
      state: stateWord,
      tone: overdue ? "danger" : INVOICE_STATE_TONE[detail.state],
      href: `/invoices/${detail.id}`,
      secondaryHref:
        detail.sentAt && token
          ? { href: `/i/${token}`, label: "Customer link" }
          : null,
      failed: false,
    });

    if (detail.state === "draft" || detail.state === "sent") {
      openInvoiceCount += 1;
      if (detail.owedCents > 0) {
        openOwed.set(detail.currency, (openOwed.get(detail.currency) ?? 0) + detail.owedCents);
      }
    }
    if (overdue) {
      overdueCount += 1;
      overdueOwed.set(detail.currency, (overdueOwed.get(detail.currency) ?? 0) + detail.owedCents);
    }
  }

  const matchedHeld = heldRows.data.filter(
    (row) => contactEmail && row.address.trim().toLowerCase() === contactEmail.toLowerCase(),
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
  for (const row of emailRows.data) {
    const subject = row.subject?.trim() || row.workflow?.trim() || "Email";
    if (heldSubjects.has(subject.toLowerCase())) continue;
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

  const dealById = new Map(deals.data.map((deal) => [deal.id, deal]));
  const stageIds = new Set<string>();
  for (const deal of deals.data) stageIds.add(deal.stage_id);
  for (const event of stageEvents.data) {
    if (event.from_stage_id) stageIds.add(event.from_stage_id);
    if (event.to_stage_id) stageIds.add(event.to_stage_id);
  }
  const stageNames = new Map<string, string>();
  if (stageIds.size > 0) {
    const names = await query<Array<{ id: string; name: string }>>(() =>
      supabase
        .from("pipeline_stages")
        .select("id, name")
        .eq("tenant_id", tenantId)
        .in("id", [...stageIds]),
    );
    if (!names.ok) return names;
    for (const row of names.data) stageNames.set(row.id, row.name);
  }

  const eventOppIds = new Set<string>();
  for (const event of stageEvents.data) {
    const deal = dealById.get(event.opportunity_id);
    if (!deal) continue;
    eventOppIds.add(deal.id);
    const toName = event.to_stage_id ? stageNames.get(event.to_stage_id) ?? "another stage" : "another stage";
    const fromName = event.from_stage_id ? stageNames.get(event.from_stage_id) ?? null : null;
    entries.push({
      key: `stage-${event.id}`,
      kind: "pipeline",
      at: event.moved_at,
      title: `Deal moved to ${toName}: ${deal.title}`,
      detail: [fromName ? `From ${fromName}` : null, deal.pipeline_name]
        .filter(Boolean)
        .join(" · ") || null,
      state: null,
      tone: "neutral",
      href: `/pipeline/${deal.id}`,
      secondaryHref: null,
      failed: false,
    });
  }
  for (const deal of deals.data) {
    const value =
      deal.value_amount == null
        ? null
        : formatMoney(Number(deal.value_amount), deal.value_currency_code ?? null);
    entries.push({
      key: `deal-${deal.id}`,
      kind: "deal",
      at: deal.created_at,
      title: `Deal opened: ${deal.title}`,
      detail: [deal.pipeline_name, deal.stage_name, value].filter(Boolean).join(" · "),
      state: null,
      tone: "neutral",
      href: `/pipeline/${deal.id}`,
      secondaryHref: null,
      failed: false,
    });
    if (
      !eventOppIds.has(deal.id) &&
      new Date(deal.updated_at).getTime() > new Date(deal.created_at).getTime()
    ) {
      entries.push({
        key: `deal-stage-${deal.id}`,
        kind: "pipeline",
        at: deal.updated_at,
        title: `Deal moved to ${deal.stage_name}: ${deal.title}`,
        detail: deal.pipeline_name || null,
        state: null,
        tone: "neutral",
        href: `/pipeline/${deal.id}`,
        secondaryHref: null,
        failed: false,
      });
    }
  }

  entries.sort(
    (left, right) => right.at.localeCompare(left.at) || right.key.localeCompare(left.key),
  );
  const hasMore = entries.length > limit;
  const visible = entries.slice(0, limit);
  const nextVisitHref = nextVisitRow
    ? bookingDetailsAvailable
      ? `/booking/details/${nextVisitRow.id}`
      : `/contacts/${contactId}?tab=visits`
    : null;
  const visitsHref = features.hasCalendar
    ? bookingDetailsAvailable
      ? "/booking"
      : `/contacts/${contactId}?tab=visits`
    : null;

  return {
    ok: true,
    data: {
      contact: { id: contact.id, name: contact.name },
      entries: visible,
      hasMore,
      page,
      showVisits: features.hasCalendar,
      showInvoices: features.hasQuotes,
      actions: {
        nextVisit:
          nextVisitRow && nextVisitHref
            ? {
                id: nextVisitRow.id,
                until: untilWords(nextVisitRow.startsAt, now, timeZone),
                service: nextVisitRow.serviceName ?? nextVisitRow.title,
                statusWords: visitStatusWords(
                  nextVisitRow.status as Parameters<typeof visitStatusWords>[0],
                ),
                href: nextVisitHref,
              }
            : null,
        visitsHref,
        openInvoiceCount,
        openOwed: moneyMapToRows(openOwed),
        overdueCount,
        overdueOwed: moneyMapToRows(overdueOwed),
        invoicesHref: features.hasQuotes ? "/invoices" : null,
      },
    },
  };
}
