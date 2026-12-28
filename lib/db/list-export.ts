import "server-only";

import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { dateInZone } from "@/lib/booking";
import { INVOICE_STATES, type CustomerInvoiceState } from "@/lib/invoice-words";
import {
  filterInvoiceRows,
  invoiceLateCsvFileName,
  invoiceLateWindow,
  invoiceStripWindow,
  isInvoiceStripFilter,
  parseInvoiceLateFilter,
  parseInvoiceSearch,
} from "@/lib/invoice-list";
import { toDownloadCsv } from "@/lib/utils/csv";
import { listExportFilename } from "@/lib/list-export-name";
import { pickMainContact } from "./company-timeline";
import { listCompanies, listCompaniesWithCounts, type CompanyListRow } from "./companies";
import { listContacts } from "./contacts";
import { listProjectsPage, type Project } from "./projects";
import { readProjectOwed } from "./project-facts";
import type { ProjectStage } from "@/lib/projects";
import type { ProjectStripFilter } from "@/lib/project-list";
import { projectSort, projectView } from "@/lib/project-facts";
import { getContactsStripSummary } from "./contacts-summary";
import { isContactStripFilter } from "@/lib/contacts-list";
import { readCompanyIds, readCompanyLastActivity, readCompanyOwed, quietCutoff } from "./company-filters";
import { companySort } from "@/lib/companies-list";
import { paymentOrder, paymentView } from "@/lib/payments-views";
import { paymentRangeBounds } from "@/lib/payment-list";
import { addDays } from "@/lib/booking";
import { EXPENSE_CSV_HEADERS, expenseCsvRows } from "@/lib/expenses";
import { listCustomerInvoicesForExport } from "./customer-invoices";
import { listAllExpenses } from "./expenses";
import { listPaymentsForExport } from "./customer-payments";
import { listRefundRowsForExport } from "./refund-list";
import { parseRefundRange, refundRangeBounds } from "@/lib/refund-list";
import { listArchivedDeals, type ArchivedDeal } from "./opportunity-archive";
import { listOpportunityCards } from "./opportunities";
import { matchesOpportunity, openPipelineCards } from "./opportunities-board";
import { listPipelines, listStagesForPipeline } from "./pipeline";
import { listQuotesForExport, todayIn, type QuoteListStatus } from "./quotes";
import { reportRange } from "./reports";
import { query, type Result } from "./result";
import { listServicesForExport } from "./services";
import type { Company, Contact, OpportunityCard, PipelineStage, Tenant } from "./types";
import { getVisitsPage } from "./visits";
import { visitStatusWords } from "./contact-visits";
import {
  parseInvoiceReportQuery,
  parsePipelineReportQuery,
  parseReportRangeSlug,
  reportKeyForSlug,
} from "@/lib/report-links";
import {
  parsePaymentDate,
  parsePaymentMethod,
  parsePaymentSearch,
  paymentCsvFileName,
} from "@/lib/payment-list";
import { visitMomentWords } from "@/lib/visit-repeat";
import { parseVisitStatusFilter, visitsSearchText } from "@/lib/visits-words";

export const LIST_EXPORT_KINDS = [
  "companies",
  "contacts",
  "deals",
  "invoices",
  "payments",
  "refunds",
  "projects",
  "visits",
  "quotes",
  "services",
  "expenses",
] as const;
export type ListExportKind = (typeof LIST_EXPORT_KINDS)[number];

export type ListExportQuery = {
  kind: ListExportKind;
  q?: string;
  company?: string;
  contact?: string;
  tag?: string;
  deleted?: string;
  archived?: string;
  sort?: string;
  dir?: string;
  source?: string;
  stage?: string;
  activity?: string;
  pipeline?: string;
  state?: string;
  range?: string;
  filter?: string;
  outcome?: string;
  status?: string;
  view?: string;
  order?: string;
  staff?: string;
  service?: string;
  owner?: string;
  from?: string;
  to?: string;
  method?: string;
  invoice?: string;
};

type ExportTenant = Pick<Tenant, "id" | "timezone"> & { currency_code?: string | null };

export type ListExport = {
  filename: string;
  csv: string;
  rowCount: number;
};

type SortSpec = { key: string; direction: "asc" | "desc" } | null;

function parseSort(sort: string | undefined, dir: string | undefined, fallback: SortSpec): SortSpec {
  if (!sort) return fallback;
  return { key: sort, direction: dir === "desc" ? "desc" : "asc" };
}

/** The same stable comparison DataTable uses on the screen. */
function sortRows<T>(
  rows: T[],
  sort: SortSpec,
  getters: Record<string, (row: T) => string | number>,
): T[] {
  if (!sort) return rows;
  const getter = getters[sort.key];
  if (!getter) return rows;
  const factor = sort.direction === "asc" ? 1 : -1;
  return rows.toSorted((a, b) => {
    const left = getter(a);
    const right = getter(b);
    if (left === right) return 0;
    if (typeof left === "number" && typeof right === "number") {
      return left > right ? factor : -factor;
    }
    return String(left) > String(right) ? factor : -factor;
  });
}

function createdDay(value: string, timeZone: string): string {
  return dateInZone(new Date(value), timeZone);
}

function centsToAmount(cents: number): string {
  return (cents / 100).toFixed(2);
}

async function readMainContactsByCompany(
  supabase: SupabaseClient,
  tenantId: string,
  companyIds: string[],
): Promise<Result<Map<string, string>>> {
  type MainContactRow = {
    company_id: string | null;
    name: string;
    last_activity_at: string | null;
  };
  const grouped = new Map<string, Array<{ name: string; lastActivityAt: string | null }>>();

  for (let start = 0; start < companyIds.length; start += 100) {
    const chunk = companyIds.slice(start, start + 100);
    for (let offset = 0; ; offset += 1000) {
      const page = await query<MainContactRow[]>(() =>
        supabase
          .from("contacts")
          .select("id, company_id, name, last_activity_at")
          .eq("tenant_id", tenantId)
          .is("deleted_at", null)
          .in("company_id", chunk)
          .order("id", { ascending: true })
          .range(offset, offset + 999),
      );
      if (!page.ok) return page;
      for (const row of page.data) {
        if (!row.company_id) continue;
        const people = grouped.get(row.company_id) ?? [];
        people.push({ name: row.name, lastActivityAt: row.last_activity_at });
        grouped.set(row.company_id, people);
      }
      if (page.data.length < 1000) break;
    }
  }

  const mainContacts = new Map<string, string>();
  for (const [companyId, people] of grouped) {
    const main = pickMainContact(people);
    if (main) mainContacts.set(companyId, main.name);
  }
  return { ok: true, data: mainContacts };
}

async function readCompaniesExport(
  supabase: SupabaseClient,
  tenant: ExportTenant,
  params: ListExportQuery,
  now: Date,
): Promise<Result<ListExport>> {
  const view =
    params.filter === "owes" || params.filter === "quiet" || params.filter === "new"
      ? params.filter
      : null;
  const listOrder = companySort(params.sort);
  const viewToday = dateInZone(now, tenant.timezone ?? "Asia/Manila");
  const owed = view === "owes" ? await readCompanyOwed(supabase, tenant.id, tenant.currency_code ?? null) : null;
  const owedIds = owed?.ok ? [...owed.data.byCompany.keys()] : [];
  let quietIds: string[] | undefined;
  if (view === "quiet") {
    const [activity, allIds] = await Promise.all([
      readCompanyLastActivity(supabase, tenant.id),
      readCompanyIds(supabase, tenant.id),
    ]);
    if (!activity.ok) return activity;
    if (!allIds.ok) return allIds;
    const cutoff = quietCutoff(viewToday);
    quietIds = allIds.data.filter((id) => {
      const newest = activity.data.get(id) ?? null;
      return !newest || newest.slice(0, 10) < cutoff;
    });
  }
  const exportIds = view === "owes" ? owedIds : view === "quiet" ? (quietIds ?? []) : undefined;
  const companies: CompanyListRow[] = [];
  for (let offset = 0; ; offset += 1000) {
    const page = await listCompaniesWithCounts(supabase, tenant.id, {
      search: params.q,
      limit: 1000,
      offset,
      ids: exportIds,
      owedIds: listOrder === "owed" && view === "owes" ? owedIds : undefined,
      addedSince: view === "new" ? `${viewToday.slice(0, 7)}-01` : undefined,
      order: listOrder === "name" ? "name" : "newest",
    });
    if (!page.ok) return page;
    companies.push(...page.data.rows);
    if (page.data.rows.length < 1000) break;
  }

  const mainContacts = await readMainContactsByCompany(
    supabase,
    tenant.id,
    companies.map((company) => company.id),
  );
  if (!mainContacts.ok) return mainContacts;

  const sorted = companies;

  const timeZone = tenant.timezone ?? "Asia/Manila";
  const headers = ["Name", "Main contact name", "Phone", "Email", "Created date"];
  const rows = sorted.map((company: Company) => [
    company.name,
    mainContacts.data.get(company.id) ?? "",
    company.phone ?? "",
    company.email ?? "",
    createdDay(company.created_at, timeZone),
  ]);
  const today = dateInZone(now, timeZone);
  return {
    ok: true,
    data: {
      filename: listExportFilename("companies", view, today),
      csv: toDownloadCsv(headers, rows),
      rowCount: rows.length,
    },
  };
}

function archivedCreatedAt(row: unknown): string | null {
  if (!row || typeof row !== "object" || Array.isArray(row)) return null;
  const created = (row as Record<string, unknown>).created_at;
  return typeof created === "string" ? created : null;
}

async function readCompanyNamesByContact(
  supabase: SupabaseClient,
  tenantId: string,
  contactIds: string[],
): Promise<Result<Map<string, string>>> {
  type Row = {
    id: string;
    company: { name: string | null } | Array<{ name: string | null }> | null;
  };
  const names = new Map<string, string>();
  for (let start = 0; start < contactIds.length; start += 100) {
    const ids = contactIds.slice(start, start + 100);
    const page = await query<Row[]>(() =>
      supabase
        .from("contacts")
        .select("id, company:companies(name)")
        .eq("tenant_id", tenantId)
        .in("id", ids),
    );
    if (!page.ok) return page;
    for (const row of page.data) {
      const company = Array.isArray(row.company) ? row.company[0] : row.company;
      if (company?.name) names.set(row.id, company.name);
    }
  }
  return { ok: true, data: names };
}

async function readDealsExport(
  supabase: SupabaseClient,
  tenant: ExportTenant,
  params: ListExportQuery,
  now: Date,
): Promise<Result<ListExport>> {
  const timeZone = tenant.timezone ?? "Asia/Manila";
  const today = todayIn(timeZone, now);
  const headers = [
    "Title",
    "Stage",
    "Amount",
    "Currency",
    "Contact name",
    "Company name",
    "Expected close date",
    "Created date",
  ];
  const reportQuery = parsePipelineReportQuery({
    range: params.range,
    outcome: params.outcome,
  });
  if (reportQuery) {
    const range = reportRange(reportQuery.key, today, timeZone);
    const archived: ArchivedDeal[] = [];
    let offset = 0;
    let total = Number.POSITIVE_INFINITY;
    while (archived.length < total) {
      const page = await listArchivedDeals(supabase, tenant.id, {
        limit: 1000,
        offset,
        lifecycle: reportQuery.outcome,
        archivedFrom: range.startIso,
        archivedBefore: range.endIso,
      });
      if (!page.ok) return page;
      total = page.data.total;
      archived.push(...page.data.rows);
      if (page.data.rows.length < 1000) break;
      offset += 1000;
    }
    const contacts = await readCompanyNamesByContact(
      supabase,
      tenant.id,
      archived.map((row) => row.contact_id),
    );
    if (!contacts.ok) return contacts;
    const rows = archived.map((row) => {
      const created = archivedCreatedAt(row.row) ?? row.archived_at;
      return [
        row.title,
        row.stage_name ?? "",
        row.value_amount ?? "",
        row.value_currency_code ?? "",
        row.contact_name ?? "",
        contacts.data.get(row.contact_id) ?? "",
        row.expected_close_date ?? "",
        createdDay(created, timeZone),
      ];
    });
    return {
      ok: true,
      data: {
        filename: listExportFilename("deals", null, today),
        csv: toDownloadCsv(headers, rows),
        rowCount: rows.length,
      },
    };
  }

  const pipelines = await listPipelines(supabase, tenant.id, { includeArchived: true });
  if (!pipelines.ok) return pipelines;

  const live = pipelines.data.filter((row) => row.archived_at === null);
  const pipeline =
    live.find((row) => row.id === params.pipeline) ??
    live.find((row) => row.is_default) ??
    live[0];

  if (!pipeline) {
    return {
      ok: true,
      data: { filename: listExportFilename("deals", null, today), csv: toDownloadCsv(headers, []), rowCount: 0 },
    };
  }

  const [stages, cards] = await Promise.all([
    listStagesForPipeline(supabase, pipeline.id),
    listOpportunityCards(supabase, pipeline.id, { openLeadsOnly: true }),
  ]);
  if (!stages.ok) return stages;
  if (!cards.ok) return cards;

  const stageName = (card: OpportunityCard, rows: PipelineStage[]) =>
    rows.find((stage) => stage.id === card.stage_id)?.name ?? "None";
  const filters = {
    q: params.q ?? "",
    source: params.source ?? "",
    tag: params.tag ?? "",
    stage: params.stage ?? "",
    activity: params.activity ?? "",
    owner: params.owner ?? "",
  };
  const matching = openPipelineCards(cards.data, stages.data).filter((card) =>
    matchesOpportunity(card, filters, now.getTime()),
  );
  const sort = parseSort(params.sort, params.dir, { key: "created", direction: "desc" });
  const sorted = sortRows(matching, sort, {
    title: (card) => card.title.toLowerCase(),
    company: (card) => (card.contact.company?.name ?? "").toLowerCase(),
    contact: (card) => card.contact.name.toLowerCase(),
    stage: (card) => stageName(card, stages.data),
    value: (card) => card.value_amount ?? -1,
    close: (card) => card.expected_close_date ?? "",
    activity: (card) => card.contact.last_activity_at ?? "",
    created: (card) => card.created_at,
  });

  const rows = sorted.map((card) => [
    card.title,
    stageName(card, stages.data),
    card.value_amount ?? "",
    card.value_currency_code ?? "",
    card.contact.name,
    card.contact.company?.name ?? "",
    card.expected_close_date ?? "",
    createdDay(card.created_at, timeZone),
  ]);
  return {
    ok: true,
    data: {
      filename: listExportFilename("deals", null, today),
      csv: toDownloadCsv(headers, rows),
      rowCount: rows.length,
    },
  };
}

async function readInvoicesExport(
  supabase: SupabaseClient,
  tenant: ExportTenant,
  params: ListExportQuery,
  now: Date,
): Promise<Result<ListExport>> {
  const timeZone = tenant.timezone ?? "Asia/Manila";
  const today = todayIn(timeZone, now);
  const parsedState =
    params.state && (INVOICE_STATES as readonly string[]).includes(params.state)
      ? (params.state as CustomerInvoiceState)
      : undefined;
  const reportQuery = parseInvoiceReportQuery({ range: params.range, filter: params.filter });
  const report = reportQuery
    ? { ...reportQuery, range: reportRange(reportQuery.key, today, timeZone) }
    : null;
  const stripFilter = !reportQuery && isInvoiceStripFilter(params.filter) ? params.filter : null;
  const lateFilter = !reportQuery ? parseInvoiceLateFilter(params.filter) : null;
  const lateWindow = lateFilter ? invoiceLateWindow(lateFilter, today) : null;
  const stripWindow = invoiceStripWindow(today, timeZone);
  const state =
    report?.filter === "unpaid" || stripFilter === "waiting" || stripFilter === "overdue" || lateFilter
      ? ("sent" as const)
      : stripFilter === "drafts"
        ? ("draft" as const)
        : parsedState;
  const companyId = z.uuid().safeParse(params.company).success ? params.company : undefined;
  const contactId = z.uuid().safeParse(params.contact).success ? params.contact : undefined;
  const invoices = await listCustomerInvoicesForExport(supabase, tenant.id, today, {
    state,
    companyId,
    contactId,
    paymentRange:
      report?.filter === "payments"
        ? { from: report.range.from, to: report.range.to }
        : stripFilter === "paid-month"
          ? { from: stripWindow.monthStart, to: stripWindow.paidMonthEnd }
          : undefined,
    sentWithBalance:
      report?.filter === "unpaid" || stripFilter === "waiting" || stripFilter === "overdue" || lateFilter
        ? true
        : undefined,
    overdueBefore: lateWindow
      ? lateWindow.dueBefore
      : stripFilter === "overdue"
        ? today
        : undefined,
    dueFrom: lateWindow?.dueFrom ?? undefined,
  });
  if (!invoices.ok) return invoices;

  const headers = [
    "Number",
    "Customer name",
    "Status",
    "Issue date",
    "Due date",
    "Total",
    "Amount paid",
    "Balance",
    "Currency",
  ];
  const matching = filterInvoiceRows(invoices.data, parseInvoiceSearch(params.q));
  const rows = matching.map((invoice) => [
    invoice.number,
    invoice.customerName ?? "",
    invoice.stateWords,
    invoice.issueDate,
    invoice.dueDate,
    centsToAmount(invoice.totalCents),
    centsToAmount(invoice.paidCents),
    centsToAmount(invoice.owedCents),
    invoice.currency,
  ]);
  return {
    ok: true,
    data: {
      filename: listExportFilename("invoices", lateFilter, today),
      csv: toDownloadCsv(headers, rows),
      rowCount: rows.length,
    },
  };
}

async function readPaymentsExport(
  supabase: SupabaseClient,
  tenant: ExportTenant,
  params: ListExportQuery,
  now: Date,
): Promise<Result<ListExport>> {
  const timeZone = tenant.timezone ?? "Asia/Manila";
  const today = todayIn(timeZone, now);
  const invoiceId = z.uuid().safeParse(params.invoice).success ? params.invoice : undefined;
  const view = paymentView(params.view, params.range ?? null);
  const monthBounds =
    view === "this-month"
      ? paymentRangeBounds("month", today)
      : view === "last-month"
        ? paymentRangeBounds("last-month", today)
        : null;
  const from =
    monthBounds?.from ?? (view === "by-client" ? addDays(today, -90) : parsePaymentDate(params.from));
  const payments = await listPaymentsForExport(supabase, tenant.id, {
    from,
    to: monthBounds?.to ?? parsePaymentDate(params.to),
    method: parsePaymentMethod(params.method),
    query: parsePaymentSearch(params.q),
    invoiceId,
    contactId: z.uuid().safeParse(params.contact).success ? params.contact : undefined,
  });
  if (!payments.ok) return payments;
  const headers = [
    "Date",
    "Amount",
    "Currency",
    "Method",
    "Reference",
    "Client",
    "Company",
    "Invoice number",
    "Recorded by",
  ];
  const order = paymentOrder(params.order);
  const ordered =
    order === "biggest"
      ? [...payments.data].sort((left, right) => right.amountCents - left.amountCents)
      : payments.data;
  const rows = ordered.map((payment) => [
    payment.paidOn,
    centsToAmount(payment.amountCents),
    payment.currency,
    payment.methodWords,
    payment.reference?.trim() || "",
    payment.contactName ?? "",
    payment.companyName ?? "",
    payment.invoiceNumber,
    payment.recordedByName?.trim() || "Team member",
  ]);
  return {
    ok: true,
    data: {
      filename: view !== "all" || order === "biggest"
        ? listExportFilename("payments", view !== "all" ? view : "biggest-first", today)
        : paymentCsvFileName(from ?? "", monthBounds?.to ?? parsePaymentDate(params.to)),
      csv: toDownloadCsv(headers, rows),
      rowCount: rows.length,
    },
  };
}

async function readContactsExport(
  supabase: SupabaseClient,
  tenant: ExportTenant,
  params: ListExportQuery,
  now: Date,
): Promise<Result<ListExport>> {
  const timeZone = tenant.timezone ?? "Asia/Manila";
  const today = dateInZone(now, timeZone);
  const filter = isContactStripFilter(params.filter) ? params.filter : null;
  let owedContactIds: readonly string[] | undefined;
  if (filter === "owed") {
    const summary = await getContactsStripSummary(supabase, tenant.id, { today, timeZone });
    if (!summary.ok) return summary;
    owedContactIds = summary.data.owedContactIds;
  }
  const companyId = z.uuid().safeParse(params.company).success ? params.company : undefined;
  const contacts: Contact[] = [];
  for (let offset = 0; ; offset += 1000) {
    const page = await listContacts(supabase, tenant.id, {
      search: params.q,
      companyId,
      tag: params.tag,
      filter,
      today,
      timeZone,
      owedContactIds,
      limit: 1000,
      offset,
    });
    if (!page.ok) return page;
    contacts.push(...page.data);
    if (page.data.length < 1000) break;
  }
  const companies = await listCompanies(supabase, tenant.id, { includeArchived: true });
  if (!companies.ok) return companies;
  const companyNames = new Map(companies.data.map((company) => [company.id, company.name]));
  const sortKey = params.sort === "name" || params.sort === "company" ? params.sort : "activity";
  const direction =
    params.dir === "asc" || params.dir === "desc"
      ? params.dir
      : sortKey === "activity"
        ? "desc"
        : "asc";
  const step = direction === "asc" ? 1 : -1;
  const value = (contact: Contact): string =>
    sortKey === "name"
      ? contact.name.toLowerCase()
      : sortKey === "company"
        ? (contact.company_id ? companyNames.get(contact.company_id) ?? "" : "").toLowerCase()
        : contact.last_activity_at ?? "";
  const sortedContacts = [...contacts].sort(
    (left, right) => value(left).localeCompare(value(right)) * step,
  );
  const headers = ["Name", "Email", "Phone", "Company", "Tags", "Stage", "Created date"];
  const rows = sortedContacts.map((contact) => [
    contact.name,
    contact.email ?? "",
    contact.phone ?? "",
    contact.company_id ? companyNames.get(contact.company_id) ?? "" : "",
    contact.tags.join(", "),
    contact.lifecycle,
    createdDay(contact.created_at, timeZone),
  ]);
  return {
    ok: true,
    data: {
      filename: listExportFilename("contacts", filter, today),
      csv: toDownloadCsv(headers, rows),
      rowCount: rows.length,
    },
  };
}

async function readProjectsExport(
  supabase: SupabaseClient,
  tenant: ExportTenant,
  params: ListExportQuery,
  now: Date,
): Promise<Result<ListExport>> {
  const timeZone = tenant.timezone ?? "Asia/Manila";
  const today = dateInZone(now, timeZone);
  const currency = tenant.currency_code ?? null;
  const view = projectView(params.stage ?? null, params.filter ?? null);
  const stageParam = view === "in_progress" || view === "done" ? (view as ProjectStage) : null;
  const order = projectSort(params.sort);
  let companyIds: string[] | null = null;
  if (view === "owes") {
    const owed = await readProjectOwed(supabase, tenant.id, currency, null, today);
    if (!owed.ok) return owed;
    companyIds = [...owed.data.byCompany.keys()];
  }
  const rows: Project[] = [];
  for (let page = 1; ; page += 1) {
    const result = await listProjectsPage(supabase, tenant.id, {
      stage: stageParam,
      page,
      filter: (params.filter ?? null) as ProjectStripFilter | null,
      search: params.q ?? null,
      today,
      order,
      companyIds,
    });
    if (!result.ok) return result;
    rows.push(...result.data.rows);
    if (page >= result.data.pageCount) break;
  }
  const headers = ["Name", "Company", "Contact", "Stage", "Start date", "Due date", "Value", "Currency"];
  const csvRows = rows.map((project) => [
    project.name,
    project.companyName ?? "",
    project.contactName ?? "",
    project.stage,
    project.startDate ?? "",
    project.dueDate ?? "",
    project.valueCents == null ? "" : centsToAmount(project.valueCents),
    project.valueCents == null ? "" : (currency ?? ""),
  ]);
  return {
    ok: true,
    data: {
      filename: listExportFilename("projects", view === "all" ? null : view, today),
      csv: toDownloadCsv(headers, csvRows),
      rowCount: csvRows.length,
    },
  };
}

async function readVisitsExport(
  supabase: SupabaseClient,
  tenant: ExportTenant,
  params: ListExportQuery,
  now: Date,
): Promise<Result<ListExport>> {
  const timeZone = tenant.timezone ?? "Asia/Manila";
  const currency = tenant.currency_code ?? null;
  const today = todayIn(timeZone, now);
  const rangeSlug = parseReportRangeSlug(params.range);
  const range = rangeSlug
    ? reportRange(reportKeyForSlug(rangeSlug), today, timeZone)
    : null;
  const statusFilter = parseVisitStatusFilter(params.status);
  const view = range ? "past" : params.view === "past" ? "past" : "upcoming";
  const staffUserId = z.uuid().safeParse(params.staff).success ? params.staff! : null;
  const serviceId = z.uuid().safeParse(params.service).success ? params.service! : null;
  const contactId = z.uuid().safeParse(params.contact).success ? params.contact! : null;
  const q = visitsSearchText(params.q);
  const filter = {
    view: view as "upcoming" | "past",
    staffUserId,
    serviceId,
    contactId,
    q,
    reportRange: range,
    statusFilter,
    pageSize: 100,
  };
  const first = await getVisitsPage(supabase, tenant.id, timeZone, currency, filter, 1, now);
  if (!first.ok) return first;
  const visits = [...first.data.rows];
  for (let page = 2; page <= first.data.pageCount; page += 1) {
    const next = await getVisitsPage(supabase, tenant.id, timeZone, currency, filter, page, now);
    if (!next.ok) return next;
    visits.push(...next.data.rows);
  }
  const headers = ["Day and time", "Person", "Service", "Price", "State", "Handled by"];
  const rows = visits.map((row) => [
    visitMomentWords(row.startsAt, timeZone),
    row.contactName,
    row.serviceName ?? row.title,
    row.priceCents === null ? "" : centsToAmount(row.priceCents),
    visitStatusWords(row.status),
    row.staffName ?? "",
  ]);
  return {
    ok: true,
    data: {
      filename: listExportFilename("visits", null, today),
      csv: toDownloadCsv(headers, rows),
      rowCount: rows.length,
    },
  };
}

const QUOTE_LIST_STATUSES = ["all", "draft", "sent", "accepted", "declined", "expired", "nudge"] as const;

async function readQuotesExport(
  supabase: SupabaseClient,
  tenant: ExportTenant,
  params: ListExportQuery,
  now: Date,
): Promise<Result<ListExport>> {
  const timeZone = tenant.timezone ?? "Asia/Manila";
  const today = todayIn(timeZone, now);
  const status = z.enum(QUOTE_LIST_STATUSES).catch("all").parse(params.status);
  const companyId = z.uuid().safeParse(params.company).success ? params.company : undefined;
  const contactId = z.uuid().safeParse(params.contact).success ? params.contact : undefined;
  const quotes = await listQuotesForExport(supabase, tenant.id, today, {
    status: status === "all" ? undefined : (status as QuoteListStatus),
    timeZone,
    companyId,
    contactId,
    search: params.q,
  });
  if (!quotes.ok) return quotes;
  const headers = [
    "Number",
    "Customer name",
    "Status",
    "Issue date",
    "Expiry date",
    "Total",
    "Currency",
  ];
  const currency = tenant.currency_code ?? "";
  const exportOrder = params.order === "order-biggest" || params.order === "order-waiting" ? params.order : null;
  const orderedQuotes = exportOrder
    ? [...quotes.data].sort((left, right) =>
        exportOrder === "order-biggest"
          ? right.totalCents - left.totalCents
          : left.createdAt.localeCompare(right.createdAt),
      )
    : quotes.data;
  const rows = orderedQuotes.map((quote) => [
    quote.number,
    quote.contactName ?? "",
    quote.statusWords,
    createdDay(quote.createdAt, timeZone),
    quote.validUntil ?? "",
    centsToAmount(quote.totalCents),
    currency,
  ]);
  return {
    ok: true,
    data: {
      filename: listExportFilename(
        "quotes",
        status !== "all" ? status : params.order === "order-biggest" || params.order === "order-waiting" ? params.order : null,
        today,
      ),
      csv: toDownloadCsv(headers, rows),
      rowCount: rows.length,
    },
  };
}

async function readExpensesExport(
  supabase: SupabaseClient,
  tenant: ExportTenant,
  params: ListExportQuery,
  now: Date,
): Promise<Result<ListExport>> {
  const timeZone = tenant.timezone ?? "Asia/Manila";
  const today = dateInZone(now, timeZone);
  // The download follows the list: bills with no paid day come only when the
  // reader has asked for them.
  const includeUnpaid = params.filter === "paid-and-unpaid";
  const rows = await listAllExpenses(supabase, tenant.id, 1000, { includeUnpaid });
  if (!rows.ok) return rows;
  const csvRows = expenseCsvRows(rows.data);
  return {
    ok: true,
    data: {
      filename: listExportFilename("expenses", includeUnpaid ? "paid-and-unpaid" : null, today),
      csv: toDownloadCsv([...EXPENSE_CSV_HEADERS], csvRows),
      rowCount: csvRows.length,
    },
  };
}

async function readServicesExport(
  supabase: SupabaseClient,
  tenant: ExportTenant,
  now: Date,
): Promise<Result<ListExport>> {
  const timeZone = tenant.timezone ?? "Asia/Manila";
  const today = todayIn(timeZone, now);
  const services = await listServicesForExport(supabase, tenant.id);
  if (!services.ok) return services;
  const headers = ["Name", "Active", "Price", "Duration", "Created date"];
  const rows = services.data.map((service) => [
    service.name,
    service.active ? "Yes" : "No",
    centsToAmount(service.priceCents),
    service.lengthMinutes,
    createdDay(service.createdAt, timeZone),
  ]);
  return {
    ok: true,
    data: {
      filename: listExportFilename("services", null, today),
      csv: toDownloadCsv(headers, rows),
      rowCount: rows.length,
    },
  };
}

async function readRefundsExport(
  supabase: SupabaseClient,
  tenant: ExportTenant,
  params: ListExportQuery,
  now: Date,
): Promise<Result<ListExport>> {
  const timeZone = tenant.timezone ?? "Asia/Manila";
  const today = todayIn(timeZone, now);
  const range = parseRefundRange(params.range);
  const bounds = refundRangeBounds(range, today);
  const refunds = await listRefundRowsForExport(supabase, tenant.id, bounds);
  if (!refunds.ok) return refunds;
  const headers = ["Day", "Client", "Invoice number", "Amount", "Currency", "Reason", "Marked by"];
  const rows = refunds.data.rows.map((refund) => [
    refund.refundedOn,
    refund.clientName ?? "",
    refund.invoiceNumber,
    centsToAmount(refund.amountCents),
    refund.currency,
    refund.reason ?? "",
    refund.refundedByName?.trim() || "Team member",
  ]);
  return {
    ok: true,
    data: {
      filename: listExportFilename("refunds", range, today),
      csv: toDownloadCsv(headers, rows),
      rowCount: rows.length,
    },
  };
}

/**
 * Builds one client list download for the signed-in tenant only. The route
 * resolves the tenant from the session and never accepts a tenant id.
 */
export async function readListExport(
  supabase: SupabaseClient,
  tenant: ExportTenant,
  params: ListExportQuery,
  options: { now?: Date } = {},
): Promise<Result<ListExport>> {
  const now = options.now ?? new Date();
  switch (params.kind) {
    case "companies":
      return readCompaniesExport(supabase, tenant, params, now);
    case "contacts":
      return readContactsExport(supabase, tenant, params, now);
    case "deals":
      return readDealsExport(supabase, tenant, params, now);
    case "invoices":
      return readInvoicesExport(supabase, tenant, params, now);
    case "payments":
      return readPaymentsExport(supabase, tenant, params, now);
    case "refunds":
      return readRefundsExport(supabase, tenant, params, now);
    case "projects":
      return readProjectsExport(supabase, tenant, params, now);
    case "visits":
      return readVisitsExport(supabase, tenant, params, now);
    case "quotes":
      return readQuotesExport(supabase, tenant, params, now);
    case "services":
      return readServicesExport(supabase, tenant, now);
    case "expenses":
      return readExpensesExport(supabase, tenant, params, now);
  }
}
