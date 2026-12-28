import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { fireAutomationTrigger } from "@/lib/automations-hooks";
import { addDays, zonedTimeToUtc } from "@/lib/booking";
import {
  lineTotalCents,
  quoteNudge,
  quoteTotalCents,
  quoteView,
  type QuoteAnswerSource,
  type QuoteDetail,
  type QuoteLineInput,
  type QuoteNudge,
  type QuoteStatus,
  type QuoteSummary,
} from "@/lib/quotes-words";
import {
  quoteListMonthRange,
  quoteSearchOrFilter,
  type QuoteListSummaryRow,
  type QuoteStripFilter,
} from "@/lib/quote-list";
import { escapeLikePattern } from "@/lib/utils/postgrest";
import { query, queryPage, type Result } from "./result";

export type QuoteListRow = QuoteSummary & {
  nudge: QuoteNudge | null;
  createdAt: string;
  contactId: string | null;
  lastChasedAt: string | null;
};
export type QuoteListStatus = QuoteStatus | "nudge" | QuoteStripFilter;

export type QuoteInput = {
  title: string;
  contactId: string | null;
  serviceId: string | null;
  validUntil: string | null;
  note: string | null;
  lines: QuoteLineInput[];
};

export type QuoteSave =
  | { saved: true; id: string }
  | {
      saved: false;
      reason: "no-line" | "title" | "person" | "service";
    };

export type QuoteUpdate =
  | { saved: true; id: string }
  | {
      saved: false;
      reason:
        | "no-line"
        | "title"
        | "person"
        | "service"
        | "not-found"
        | "not-draft"
        | "changed";
    };

type Link = { id: string; name: string } | { id: string; name: string }[] | null;
type ContactRow = {
  name: string;
  company_id: string | null;
  company: { id: string; name: string } | { id: string; name: string }[] | null;
};

type ListRow = {
  id: string;
  number: string;
  title: string;
  status: QuoteStatus;
  valid_until: string | null;
  decided_at: string | null;
  sent_at: string | null;
  last_chased_at: string | null;
  answer_source: QuoteAnswerSource | null;
  created_at: string;
  contact: Link;
  lines: Array<{ quantity: number; unit_price_cents: number }> | null;
};

type DetailRow = {
  id: string;
  number: string;
  title: string;
  status: QuoteStatus;
  valid_until: string | null;
  note: string | null;
  sent_at: string | null;
  decided_at: string | null;
  answer_source: QuoteAnswerSource | null;
  contact_id: string | null;
  service_id: string | null;
  created_at: string;
  updated_at: string;
  contact: ContactRow | ContactRow[] | null;
  service: { id: string; name: string } | { id: string; name: string }[] | null;
  signature:
    | { signer_name: string; signature_image: string; accepted_at: string }
    | Array<{ signer_name: string; signature_image: string; accepted_at: string }>
    | null;
  lines: Array<{
    id: string;
    description: string;
    quantity: number;
    unit_price_cents: number;
    position: number;
  }> | null;
};

function one<T>(value: T | T[] | null): T | null {
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

const LIST_SELECT =
  "id, number, title, status, valid_until, decided_at, sent_at, last_chased_at, answer_source, created_at, contact:contacts(id, name), lines:quote_lines(quantity, unit_price_cents)";

const DETAIL_SELECT =
  "id, number, title, status, valid_until, note, sent_at, decided_at, answer_source, contact_id, service_id, created_at, updated_at, contact:contacts(name, company_id, company:companies(id, name)), service:services(id, name), signature:quote_signatures(signer_name, signature_image, accepted_at), lines:quote_lines(id, description, quantity, unit_price_cents, position)";

/** The day it is where the business is, as the dates on screen use it. */
export function todayIn(timeZone: string, now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/**
 * One read for the list. A quote with no line still lists, at nothing, because
 * a draft the owner has not finished is a real draft.
 */
export const QUOTE_PAGE_SIZE = 50;

/** Sent more than three days ago, in the business's own time zone. */
function nudgeOr(today: string, timeZone: string): string {
  const threshold = zonedTimeToUtc(addDays(today, -3), "00:00", timeZone).toISOString();
  return `valid_until.lt.${today},sent_at.lt.${threshold}`;
}

/** A sent quote that is still open: no end date, or an end date today or later. */
export function quoteWaitingOr(today: string): string {
  return `valid_until.is.null,valid_until.gte.${today}`;
}

/** Sent and not answered or ended: the Quotes page waiting filter, counted. */
export async function countQuotesWaiting(
  client: SupabaseClient,
  tenantId: string,
  today: string,
): Promise<Result<number>> {
  return query<number>(async () => {
    const { count, error } = await client
      .from("quotes")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .eq("status", "sent")
      .or(quoteWaitingOr(today));
    return { data: count ?? 0, error };
  });
}

export async function listQuotes(
  client: SupabaseClient,
  tenantId: string,
  today: string = new Date().toISOString().slice(0, 10),
  {
    page = 1,
    status,
    timeZone = "UTC",
    companyId,
    contactId,
    search,
  }: {
    page?: number;
    status?: QuoteListStatus;
    timeZone?: string;
    companyId?: string;
    contactId?: string;
    search?: string;
  } = {},
): Promise<Result<QuoteListRow[]> & { total?: number; allTotal?: number; nudgeCount?: number }> {
  const searchText = (search ?? "").trim().slice(0, 80);
  const month = quoteListMonthRange(today, timeZone);
  const select = companyId
    ? LIST_SELECT.replace("contact:contacts(id, name)", "contact:contacts!inner(id, name)")
    : LIST_SELECT;

  let contactIds: string[] = [];
  if (searchText) {
    const contacts = await query<Array<{ id: string }>>(() => {
      let request = client
        .from("contacts")
        .select("id")
        .eq("tenant_id", tenantId)
        .ilike("name", `%${escapeLikePattern(searchText)}%`);
      if (companyId) request = request.eq("company_id", companyId);
      return request
        .order("name", { ascending: true })
        .order("id", { ascending: true })
        .limit(50);
    });
    if (!contacts.ok) return contacts;
    contactIds = contacts.data.map((row) => row.id);
  }

  const rows = await queryPage(() => {
    let request = client
      .from("quotes")
      .select(select, { count: "exact" })
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .is("deleted_at", null);
    if (companyId) request = request.eq("contacts.company_id", companyId);
    if (contactId) request = request.eq("contact_id", contactId);
    if (searchText) request = request.or(quoteSearchOrFilter(searchText, contactIds));
    // As in quoteView, an answered quote retains its answer after its end date.
    if (status === "expired") {
      request = request.or(`status.eq.expired,and(status.in.(draft,sent),valid_until.lt.${today})`);
    } else if (status === "nudge") {
      request = request.in("status", ["draft", "sent"]).or(nudgeOr(today, timeZone));
    } else if (status === "waiting") {
      request = request.eq("status", "sent").or(quoteWaitingOr(today));
    } else if (status === "accepted-month") {
      request = request
        .eq("status", "accepted")
        .gte("decided_at", month.startIso)
        .lt("decided_at", month.endIso);
    } else if (status === "declined-expired-month") {
      request = request.or(
        [
          `and(status.eq.declined,decided_at.gte.${month.startIso},decided_at.lt.${month.endIso})`,
          `and(status.in.(draft,sent,expired),valid_until.gte.${month.monthStart},valid_until.lt.${today})`,
        ].join(","),
      );
    } else if (status === "drafts") {
      request = request.eq("status", "draft").or(quoteWaitingOr(today));
    } else if (status) {
      request = request.eq("status", status);
      if (status === "draft" || status === "sent") request = request.or(quoteWaitingOr(today));
    }
    return request
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range((page - 1) * QUOTE_PAGE_SIZE, page * QUOTE_PAGE_SIZE - 1)
      .returns<ListRow[]>();
  });
  if (!rows.ok) return rows;

  const nudge = await query<number>(async () => {
    let request = client
      .from("quotes")
      .select(companyId ? "id, contact:contacts!inner(name)" : "id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .in("status", ["draft", "sent"])
      .or(nudgeOr(today, timeZone));
    if (companyId) request = request.eq("contacts.company_id", companyId);
    if (contactId) request = request.eq("contact_id", contactId);
    const { count, error } = await request;
    return { data: count ?? 0, error };
  });
  if (!nudge.ok) return nudge;

  let allTotal = rows.data.total;
  if (status || searchText || contactId) {
    const all = await query<number>(async () => {
      let request = client
        .from("quotes")
        .select(companyId ? "id, contact:contacts!inner(name)" : "id", { count: "exact", head: true })
        .eq("tenant_id", tenantId)
        .is("deleted_at", null);
      if (companyId) request = request.eq("contacts.company_id", companyId);
      if (contactId) request = request.eq("contact_id", contactId);
      const { count, error } = await request;
      return { data: count ?? 0, error };
    });
    if (!all.ok) return all;
    allTotal = all.data;
  }

  return {
    ok: true,
    total: rows.data.total,
    allTotal,
    nudgeCount: nudge.data,
    data: rows.data.rows.map((row) => {
      const view = quoteView(row.status, row.valid_until, today, row.answer_source);
      const contact = one(row.contact);
      return {
        id: row.id,
        number: row.number,
        title: row.title,
        contactId: contact?.id ?? null,
        contactName: contact?.name ?? null,
        status: view.status,
        statusWords: view.statusWords,
        expired: view.expired,
        answered: row.status === "accepted" || row.status === "declined",
        answerSource: row.answer_source,
        answeredAt: row.decided_at,
        totalCents: quoteTotalCents(
          (row.lines ?? []).map((line) => ({
            description: "",
            quantity: Number(line.quantity),
            unitPriceCents: line.unit_price_cents,
          })),
        ),
        validUntil: row.valid_until,
        sentAt: row.sent_at,
        nudge: quoteNudge({
          status: row.status,
          validUntil: row.valid_until,
          sentAt: row.sent_at,
          today,
          timeZone,
        }),
        createdAt: row.created_at,
        lastChasedAt: row.last_chased_at ?? null,
      };
    }),
  };
}

type SummaryRow = {
  status: QuoteStatus;
  valid_until: string | null;
  decided_at: string | null;
  answer_source: QuoteAnswerSource | null;
  lines: Array<{ quantity: number; unit_price_cents: number }> | null;
};

/** Every quote in the strip's scope, so the four numbers do not change with the page or filter. */
export async function listQuoteSummaryRows(
  client: SupabaseClient,
  tenantId: string,
  today: string,
  {
    companyId,
    contactId,
  }: { timeZone?: string; companyId?: string; contactId?: string } = {},
): Promise<Result<QuoteListSummaryRow[]>> {
  const select = companyId
    ? "status, valid_until, decided_at, answer_source, contact:contacts!inner(id), lines:quote_lines(quantity, unit_price_cents)"
    : "status, valid_until, decided_at, answer_source, lines:quote_lines(quantity, unit_price_cents)";
  const rows = await query<SummaryRow[]>(() => {
    let request = client.from("quotes").select(select).eq("tenant_id", tenantId)
    .is("deleted_at", null);
    if (companyId) request = request.eq("contacts.company_id", companyId);
    if (contactId) request = request.eq("contact_id", contactId);
    return request.returns<SummaryRow[]>();
  });
  if (!rows.ok) return rows;
  return {
    ok: true,
    data: rows.data.map((row) => {
      const view = quoteView(row.status, row.valid_until, today, row.answer_source);
      return {
        status: view.status,
        totalCents: quoteTotalCents(
          (row.lines ?? []).map((line) => ({
            description: "",
            quantity: Number(line.quantity),
            unitPriceCents: line.unit_price_cents,
          })),
        ),
        validUntil: row.valid_until,
        answeredAt: row.decided_at,
      };
    }),
  };
}

/** Every matching quote for a spreadsheet download, newest first, in pages. */
export async function listQuotesForExport(
  client: SupabaseClient,
  tenantId: string,
  today: string,
  options: {
    status?: QuoteListStatus;
    timeZone?: string;
    companyId?: string;
    contactId?: string;
    search?: string;
  } = {},
): Promise<Result<QuoteListRow[]>> {
  const rows: QuoteListRow[] = [];
  let page = 1;
  let total = Number.POSITIVE_INFINITY;
  while (rows.length < total) {
    const result = await listQuotes(client, tenantId, today, { ...options, page });
    if (!result.ok) return result;
    total = result.total ?? 0;
    rows.push(...result.data);
    if (result.data.length === 0) break;
    page += 1;
  }
  return { ok: true, data: rows };
}

/** One quote, held to this business, with its lines in the order they were typed. */
export async function getQuote(
  client: SupabaseClient,
  tenantId: string,
  id: string,
  today: string = new Date().toISOString().slice(0, 10),
): Promise<Result<QuoteDetail | null>> {
  const row = await query<DetailRow | null>(() =>
    client
      .from("quotes")
      .select(DETAIL_SELECT)
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .eq("id", id)
      .is("deleted_at", null)
      .maybeSingle<DetailRow>(),
  );
  if (!row.ok) return row;
  if (!row.data) return { ok: true, data: null };

  const data = row.data;
  const lines = (data.lines ?? [])
    .slice()
    .sort((a, b) => a.position - b.position)
    .map((line) => ({
      id: line.id,
      description: line.description,
      quantity: Number(line.quantity),
      unitPriceCents: line.unit_price_cents,
      position: line.position,
      lineTotalCents: lineTotalCents(Number(line.quantity), line.unit_price_cents),
    }));

  const view = quoteView(data.status, data.valid_until, today, data.answer_source);
  const contact = one(data.contact);
  const company = contact ? one(contact.company) : null;
  const signature = one(data.signature);

  return {
    ok: true,
    data: {
      id: data.id,
      number: data.number,
      title: data.title,
      contactId: data.contact_id,
      contactName: contact?.name ?? null,
      companyId: company?.id ?? null,
      companyName: company?.name ?? null,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
      serviceId: data.service_id,
      status: view.status,
      statusWords: view.statusWords,
      expired: view.expired,
      answered: data.status === "accepted" || data.status === "declined",
      answerSource: data.answer_source,
      answeredAt: data.decided_at,
      totalCents: lines.reduce((sum, line) => sum + line.lineTotalCents, 0),
      validUntil: data.valid_until,
      sentAt: data.sent_at,
      serviceName: one(data.service)?.name ?? null,
      note: data.note,
      decidedAt: data.decided_at,
      signature: signature
        ? {
            name: signature.signer_name,
            image: signature.signature_image,
            signedAt: signature.accepted_at,
          }
        : null,
      lines,
    },
  };
}

type CopyRow = {
  title: string;
  contact_id: string | null;
  service_id: string | null;
  note: string | null;
  lines: Array<{
    description: string;
    quantity: number;
    unit_price_cents: number;
    position: number;
  }> | null;
};

export type QuoteCopy =
  | { copied: true; id: string }
  | { copied: false; reason: "not-found" | "refused" };

/**
 * A new draft with the same customer, lines, note and prices. It carries no
 * link, no sent day and no end date, so a copy of an ended quote starts fresh.
 */
export async function copyQuote(
  client: SupabaseClient,
  tenantId: string,
  id: string,
): Promise<Result<QuoteCopy>> {
  const row = await query<CopyRow | null>(() =>
    client
      .from("quotes")
      .select("title, contact_id, service_id, note, lines:quote_lines(description, quantity, unit_price_cents, position)")
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .eq("id", id)
      .maybeSingle<CopyRow>(),
  );
  if (!row.ok) return row;
  if (!row.data) return { ok: true, data: { copied: false, reason: "not-found" } };

  const lines = (row.data.lines ?? [])
    .slice()
    .sort((a, b) => a.position - b.position)
    .map((line) => ({
      description: line.description,
      quantity: Number(line.quantity),
      unitPriceCents: line.unit_price_cents,
    }));
  const made = await createQuote(client, tenantId, {
    title: row.data.title,
    contactId: row.data.contact_id,
    serviceId: row.data.service_id,
    validUntil: null,
    note: row.data.note,
    lines,
  });
  if (!made.ok) return made;
  if (!made.data.saved) return { ok: true, data: { copied: false, reason: "refused" } };
  return { ok: true, data: { copied: true, id: made.data.id } };
}

async function linkInTenant(
  client: SupabaseClient,
  table: "contacts" | "services",
  tenantId: string,
  id: string,
): Promise<Result<boolean>> {
  const found = await query<{ id: string } | null>(() =>
    client.from(table).select("id").eq("tenant_id", tenantId).eq("id", id).maybeSingle<{ id: string }>(),
  );
  if (!found.ok) return found;
  return { ok: true, data: Boolean(found.data) };
}

/**
 * A quote is saved as a draft with its lines in one go. A quote with no line is
 * refused here, because a price with nothing in it says nothing to a customer.
 */
export async function createQuote(
  client: SupabaseClient,
  tenantId: string,
  input: QuoteInput,
): Promise<Result<QuoteSave>> {
  const title = input.title.trim();
  if (!title) return { ok: true, data: { saved: false, reason: "title" } };

  const lines = input.lines
    .map((line) => ({
      description: line.description.trim(),
      quantity: Number(line.quantity),
      unit_price_cents: Math.round(line.unitPriceCents),
    }))
    .filter((line) => line.description.length > 0);
  if (lines.length === 0) return { ok: true, data: { saved: false, reason: "no-line" } };

  if (input.contactId) {
    const person = await linkInTenant(client, "contacts", tenantId, input.contactId);
    if (!person.ok) return person;
    if (!person.data) return { ok: true, data: { saved: false, reason: "person" } };
  }
  if (input.serviceId) {
    const service = await linkInTenant(client, "services", tenantId, input.serviceId);
    if (!service.ok) return service;
    if (!service.data) return { ok: true, data: { saved: false, reason: "service" } };
  }

  const quote = await query<{ id: string } | null>(() =>
    client
      .from("quotes")
      .insert({
        tenant_id: tenantId,
        contact_id: input.contactId,
        service_id: input.serviceId,
        title,
        status: "draft",
        valid_until: input.validUntil,
        note: input.note?.trim() ? input.note.trim() : null,
      })
      .select("id")
      .maybeSingle<{ id: string }>(),
  );
  if (!quote.ok) return quote;
  if (!quote.data) return { ok: true, data: { saved: false, reason: "title" } };

  const saved = await query<null>(async () => {
    const { error } = await client.from("quote_lines").insert(
      lines.map((line, index) => ({
        quote_id: quote.data!.id,
        description: line.description,
        quantity: line.quantity,
        unit_price_cents: line.unit_price_cents,
        position: index,
      })),
    );
    return { data: null, error };
  });
  if (!saved.ok) {
    // A quote with no line says nothing to a customer, so a half saved quote
    // must not stay behind.
    await client.from("quotes").delete().eq("tenant_id", tenantId).eq("id", quote.data.id);
    return saved;
  }

  return { ok: true, data: { saved: true, id: quote.data.id } };
}

/**
 * Change a draft in place: the same fields and the same one-go lines as a create,
 * guarded by the draft status and the updated time the form loaded with. The
 * link, sent day, answer and status are never part of the write.
 */
export async function updateQuote(
  client: SupabaseClient,
  tenantId: string,
  id: string,
  input: QuoteInput,
  expectedUpdatedAt: string,
  today?: string,
): Promise<Result<QuoteUpdate>> {
  const held = await query<{
    status: QuoteStatus;
    valid_until: string | null;
    answer_source: QuoteAnswerSource | null;
    updated_at: string;
  } | null>(() =>
    client
      .from("quotes")
      .select("status, valid_until, answer_source, updated_at")
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .eq("id", id)
      .maybeSingle<{
        status: QuoteStatus;
        valid_until: string | null;
        answer_source: QuoteAnswerSource | null;
        updated_at: string;
      }>(),
  );
  if (!held.ok) return held;
  if (!held.data) return { ok: true, data: { saved: false, reason: "not-found" } };
  if (held.data.updated_at !== expectedUpdatedAt) {
    return { ok: true, data: { saved: false, reason: "changed" } };
  }
  if (
    held.data.status !== "draft" ||
    (today && quoteView(held.data.status, held.data.valid_until, today, held.data.answer_source).status !== "draft")
  ) {
    return { ok: true, data: { saved: false, reason: "not-draft" } };
  }

  const title = input.title.trim();
  if (!title) return { ok: true, data: { saved: false, reason: "title" } };

  const lines = input.lines
    .map((line) => ({
      description: line.description.trim(),
      quantity: Number(line.quantity),
      unit_price_cents: Math.round(line.unitPriceCents),
    }))
    .filter((line) => line.description.length > 0);
  if (lines.length === 0) return { ok: true, data: { saved: false, reason: "no-line" } };

  if (input.contactId) {
    const person = await linkInTenant(client, "contacts", tenantId, input.contactId);
    if (!person.ok) return person;
    if (!person.data) return { ok: true, data: { saved: false, reason: "person" } };
  }
  if (input.serviceId) {
    const service = await linkInTenant(client, "services", tenantId, input.serviceId);
    if (!service.ok) return service;
    if (!service.data) return { ok: true, data: { saved: false, reason: "service" } };
  }

  const updated = await query<Array<{ id: string }>>(async () => {
    const { data, error } = await client
      .from("quotes")
      .update({
        contact_id: input.contactId,
        service_id: input.serviceId,
        title,
        valid_until: input.validUntil,
        note: input.note?.trim() ? input.note.trim() : null,
      })
      .eq("tenant_id", tenantId)
      .eq("id", id)
      .eq("status", "draft")
      .eq("updated_at", expectedUpdatedAt)
      .select("id");
    return { data: data ?? [], error };
  });
  if (!updated.ok) return updated;
  if (updated.data.length !== 1) {
    return { ok: true, data: { saved: false, reason: "changed" } };
  }

  const cleared = await query<null>(async () => {
    const { error } = await client.from("quote_lines").delete().eq("quote_id", id);
    return { data: null, error };
  });
  if (!cleared.ok) return cleared;

  const saved = await query<null>(async () => {
    const { error } = await client.from("quote_lines").insert(
      lines.map((line, index) => ({
        quote_id: id,
        description: line.description,
        quantity: line.quantity,
        unit_price_cents: line.unit_price_cents,
        position: index,
      })),
    );
    return { data: null, error };
  });
  if (!saved.ok) return saved;

  return { ok: true, data: { saved: true, id } };
}

/** The one write a status button makes: the status, and the day it happened. */
export async function markQuote(
  client: SupabaseClient,
  tenantId: string,
  id: string,
  status: Exclude<QuoteStatus, "draft" | "expired">,
  now: Date = new Date(),
  answerSource: QuoteAnswerSource = "owner",
  today?: string,
): Promise<Result<boolean>> {
  // A page that knows the day it is closes the presses on an ended quote and on
  // a quote the customer already answered.
  const held = await client
    .from("quotes")
    .select("status, valid_until, answer_source, contact_id")
    .eq("tenant_id", tenantId)
    .is("deleted_at", null)
    .eq("id", id)
    .maybeSingle<{
      status: QuoteStatus;
      valid_until: string | null;
      answer_source: QuoteAnswerSource | null;
      contact_id: string | null;
    }>();
  const previous = held.data;
  if (!previous) return { ok: true, data: false };
  if (
    today &&
    quoteView(previous.status, previous.valid_until, today, previous.answer_source).expired
  ) {
    return { ok: true, data: false };
  }

  const at = now.toISOString();
  const patch =
    status === "sent"
      ? { status, sent_at: at }
      : { status, decided_at: at, answer_source: answerSource };
  const fromOwner = status !== "sent" && answerSource === "owner";

  const result = await query<boolean>(async () => {
    const base = client
      .from("quotes")
      .update(patch)
      .eq("tenant_id", tenantId)
      .eq("id", id);
    // An owner press must never overwrite the customer's own answer.
    const guarded = fromOwner ? base.or("answer_source.is.null,answer_source.eq.owner") : base;
    const { data, error } = await guarded.select("id");
    if (error) return { data: null, error };
    return { data: (data ?? []).length === 1, error: null };
  });
  if (
    result.ok &&
    result.data &&
    status === "accepted" &&
    previous.status !== "accepted" &&
    previous.contact_id
  ) {
    await fireAutomationTrigger({
      tenantId,
      triggerType: "quote_accepted",
      sourceRecordId: id,
      contactId: previous.contact_id,
    });
  }
  return result;
}

/**
 * The quote a lead already has, so the lead's press opens it instead of making
 * a second one. A lead is a contact, so the existing contact link is enough.
 */
export type LeadQuoteRow = {
  id: string;
  number: string;
  title: string;
  status: QuoteStatus;
  validUntil: string | null;
  sentAt: string | null;
  answerSource: QuoteAnswerSource | null;
};

export async function getQuoteForContact(
  client: SupabaseClient,
  tenantId: string,
  contactId: string,
): Promise<Result<LeadQuoteRow | null>> {
  const row = await query<{
    id: string;
    number: string;
    title: string;
    status: QuoteStatus;
    valid_until: string | null;
    sent_at: string | null;
    answer_source: QuoteAnswerSource | null;
  } | null>(() =>
    client
      .from("quotes")
      .select("id, number, title, status, valid_until, sent_at, answer_source")
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .eq("contact_id", contactId)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle(),
  );
  if (!row.ok) return row;
  if (!row.data) return { ok: true, data: null };
  return {
    ok: true,
    data: {
      id: row.data.id,
      number: row.data.number,
      title: row.data.title,
      status: row.data.status,
      validUntil: row.data.valid_until,
      sentAt: row.data.sent_at,
      answerSource: row.data.answer_source,
    },
  };
}

export type ServiceChoice = { id: string; name: string; priceCents: number };

/** The menu of services a new quote can start from, offered or not. */
export async function listServiceChoices(
  client: SupabaseClient,
  tenantId: string,
): Promise<Result<ServiceChoice[]>> {
  const rows = await query<Array<{ id: string; name: string; price_cents: number }>>(() =>
    client
      .from("services")
      .select("id, name, price_cents")
      .eq("tenant_id", tenantId)
      .order("is_active", { ascending: false })
      .order("name"),
  );
  if (!rows.ok) return rows;
  return {
    ok: true,
    data: rows.data.map((row) => ({ id: row.id, name: row.name, priceCents: row.price_cents })),
  };
}
