import "server-only";

import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { dateInZone } from "@/lib/booking";
import { INVOICE_STATES, type CustomerInvoiceState } from "@/lib/invoice-words";
import { toDownloadCsv } from "@/lib/utils/csv";
import { pickMainContact } from "./company-timeline";
import { listCompanies, listCompaniesWithCounts, type CompanyListRow } from "./companies";
import { listContacts } from "./contacts";
import { listCustomerInvoicesForExport } from "./customer-invoices";
import { listOpportunityCards } from "./opportunities";
import { matchesOpportunity, openPipelineCards } from "./opportunities-board";
import { listPipelines, listStagesForPipeline } from "./pipeline";
import { todayIn } from "./quotes";
import { query, type Result } from "./result";
import type { Company, Contact, OpportunityCard, PipelineStage, Tenant } from "./types";

export const LIST_EXPORT_KINDS = ["contacts", "companies", "deals", "invoices"] as const;
export type ListExportKind = (typeof LIST_EXPORT_KINDS)[number];

export type ListExportQuery = {
  kind: ListExportKind;
  q?: string;
  company?: string;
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
};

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

async function readContactsExport(
  supabase: SupabaseClient,
  tenant: Pick<Tenant, "id" | "timezone">,
  params: ListExportQuery,
  now: Date,
): Promise<Result<ListExport>> {
  const filters = {
    search: params.q,
    lifecycle: "won" as const,
    companyId: params.company || undefined,
    tag: params.tag || undefined,
    includeDeleted: params.deleted === "on",
    includeArchived: params.archived === "on",
  };

  const contacts: Contact[] = [];
  for (let offset = 0; ; offset += 1000) {
    const page = await listContacts(supabase, tenant.id, { ...filters, limit: 1000, offset });
    if (!page.ok) return page;
    contacts.push(...page.data);
    if (page.data.length < 1000) break;
  }

  const companies = await listCompanies(supabase, tenant.id);
  if (!companies.ok) return companies;
  const companyNames = new Map(companies.data.map((company) => [company.id, company.name]));
  const sort = parseSort(params.sort, params.dir, { key: "activity", direction: "desc" });
  const sorted = sortRows(contacts, sort, {
    name: (row) => row.name.toLowerCase(),
    company: (row) =>
      (row.company_id ? companyNames.get(row.company_id) ?? "" : "").toLowerCase(),
    activity: (row) => row.last_activity_at ?? "",
    since: (row) => row.won_at ?? "",
  });

  const timeZone = tenant.timezone ?? "Asia/Manila";
  const headers = ["Name", "Email", "Phone", "Company", "Tags", "Created date"];
  const rows = sorted.map((contact) => [
    contact.name,
    contact.email ?? "",
    contact.phone ?? "",
    contact.company_id ? companyNames.get(contact.company_id) ?? "" : "",
    (contact.tags ?? []).join(", "),
    createdDay(contact.created_at, timeZone),
  ]);
  const today = dateInZone(now, timeZone);
  return {
    ok: true,
    data: {
      filename: `contacts-${today}.csv`,
      csv: toDownloadCsv(headers, rows),
      rowCount: rows.length,
    },
  };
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
  tenant: Pick<Tenant, "id" | "timezone">,
  params: ListExportQuery,
  now: Date,
): Promise<Result<ListExport>> {
  const companies: CompanyListRow[] = [];
  for (let offset = 0; ; offset += 1000) {
    const page = await listCompaniesWithCounts(supabase, tenant.id, {
      search: params.q,
      limit: 1000,
      offset,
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

  const sort = parseSort(params.sort, params.dir, { key: "name", direction: "asc" });
  const sorted = sortRows(companies, sort, {
    name: (row) => row.name.toLowerCase(),
    people: (row) => row.people_count,
  });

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
      filename: `companies-${today}.csv`,
      csv: toDownloadCsv(headers, rows),
      rowCount: rows.length,
    },
  };
}

async function readDealsExport(
  supabase: SupabaseClient,
  tenant: Pick<Tenant, "id" | "timezone">,
  params: ListExportQuery,
  now: Date,
): Promise<Result<ListExport>> {
  const pipelines = await listPipelines(supabase, tenant.id, { includeArchived: true });
  if (!pipelines.ok) return pipelines;

  const live = pipelines.data.filter((row) => row.archived_at === null);
  const pipeline =
    live.find((row) => row.id === params.pipeline) ??
    live.find((row) => row.is_default) ??
    live[0];

  const timeZone = tenant.timezone ?? "Asia/Manila";
  const today = dateInZone(now, timeZone);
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
  if (!pipeline) {
    return {
      ok: true,
      data: { filename: `deals-${today}.csv`, csv: toDownloadCsv(headers, []), rowCount: 0 },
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
      filename: `deals-${today}.csv`,
      csv: toDownloadCsv(headers, rows),
      rowCount: rows.length,
    },
  };
}

async function readInvoicesExport(
  supabase: SupabaseClient,
  tenant: Pick<Tenant, "id" | "timezone">,
  params: ListExportQuery,
  now: Date,
): Promise<Result<ListExport>> {
  const timeZone = tenant.timezone ?? "Asia/Manila";
  const today = todayIn(timeZone, now);
  const state =
    params.state && (INVOICE_STATES as readonly string[]).includes(params.state)
      ? (params.state as CustomerInvoiceState)
      : undefined;
  const companyId = z.uuid().safeParse(params.company).success ? params.company : undefined;
  const invoices = await listCustomerInvoicesForExport(supabase, tenant.id, today, {
    state,
    companyId,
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
  ];
  const rows = invoices.data.map((invoice) => [
    invoice.number,
    invoice.customerName ?? "",
    invoice.stateWords,
    invoice.issueDate,
    invoice.dueDate,
    centsToAmount(invoice.totalCents),
    centsToAmount(invoice.paidCents),
    centsToAmount(invoice.owedCents),
  ]);
  return {
    ok: true,
    data: {
      filename: `invoices-${today}.csv`,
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
  tenant: Pick<Tenant, "id" | "timezone">,
  params: ListExportQuery,
  options: { now?: Date } = {},
): Promise<Result<ListExport>> {
  const now = options.now ?? new Date();
  switch (params.kind) {
    case "contacts":
      return readContactsExport(supabase, tenant, params, now);
    case "companies":
      return readCompaniesExport(supabase, tenant, params, now);
    case "deals":
      return readDealsExport(supabase, tenant, params, now);
    case "invoices":
      return readInvoicesExport(supabase, tenant, params, now);
  }
}
