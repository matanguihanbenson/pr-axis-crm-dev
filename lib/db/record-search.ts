import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { featureKey } from "@/lib/modules";
import { projectStageLabel, type ProjectStage } from "@/lib/projects";
import {
  RECORD_SEARCH_GROUP_LIMIT,
  RECORD_SEARCH_MAX_QUERY,
  RECORD_SEARCH_MIN,
  recordSeeAllHref,
  sortRecordItems,
  type RecordSearch,
  type RecordSearchGroup,
  type RecordSearchGroupKey,
  type RecordSearchItem,
} from "@/lib/record-search";
import { formatDate } from "@/lib/utils/format";
import { formatMoney } from "@/lib/utils/money";
import { escapeLikePattern, escapeOrValue } from "@/lib/utils/postgrest";
import { withoutRefunded } from "./payment-refunds";
import { query, type Result } from "./result";

type Joined<T> = T | T[] | null;

type GroupRead = {
  key: RecordSearchGroupKey;
  label: string;
  read: () => Promise<Result<{ rows: RecordSearchItem[]; total: number }>>;
};

export type RecordSearchOptions = {
  /** The business currency. Another currency is never shown as if it were this one. */
  businessCurrency?: string | null;
  canSeeMoney?: boolean;
  timeZone?: string;
};

function one<T>(value: Joined<T>): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

function likePattern(term: string): string {
  return `%${escapeLikePattern(term)}%`;
}

/** The app's own words for a stored expense category, or the stored text. */
function categoryWords(category: string): string {
  const key = category.trim().toLowerCase();
  return key ? key.charAt(0).toUpperCase() + key.slice(1) : "No category";
}

/** The line that tells a person or a lead apart: company, then email, then phone. */
function personDetail(row: {
  company: Joined<{ name: string | null }>;
  email?: string | null;
  phone?: string | null;
}): string | null {
  const parts = [one(row.company)?.name, row.email, row.phone].filter(
    (part): part is string => Boolean(part),
  );
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** "Logos · Dec 12, 2026" for a dated money record. */
function datedDetail(name: string | null, day: string | null, timeZone: string): string | null {
  const parts = [name, day ? formatDate(day, timeZone) : null].filter(
    (part): part is string => Boolean(part),
  );
  return parts.length > 0 ? parts.join(" · ") : null;
}

type QuoteLine = { quantity: number | string; unit_price_cents: number | string };

function quoteTotalCents(lines: QuoteLine | QuoteLine[] | null): number {
  const rows = Array.isArray(lines) ? lines : lines ? [lines] : [];
  const cents = rows.reduce((sum, line) => {
    const quantity = Number(line.quantity);
    const unit = Number(line.unit_price_cents);
    if (!Number.isFinite(quantity) || !Number.isFinite(unit)) return sum;
    return sum + Math.round(quantity * unit);
  }, 0);
  return Math.max(0, cents);
}

/**
 * Searches the signed-in business's own records for the global search overlay.
 * Every read carries the tenant id, skips deleted or archived rows, filters to
 * records the plan's enabled features allow, and caps each group in the query
 * itself. Each group count is the database's exact count, not the fetched rows.
 * Amounts are read only when the caller may see money, and only in the business
 * currency, so another currency never looks like this business's own money.
 */
export async function searchBusinessRecords(
  supabase: SupabaseClient,
  tenantId: string,
  rawQuery: string,
  enabledFeatureKeys: readonly string[],
  options: RecordSearchOptions = {},
): Promise<Result<RecordSearch>> {
  const search = rawQuery.trim().slice(0, RECORD_SEARCH_MAX_QUERY);
  if (search.length < RECORD_SEARCH_MIN) {
    return { ok: true, data: { query: search, groups: [], total: 0 } };
  }

  const businessCurrency = (options.businessCurrency ?? "").toUpperCase();
  const canSeeMoney = Boolean(options.canSeeMoney) && businessCurrency.length === 3;
  const timeZone = options.timeZone ?? "UTC";

  const money = (cents: number | string | null, currency: string | null): string | null => {
    if (!canSeeMoney) return null;
    const code = (currency ?? businessCurrency).toUpperCase();
    if (code !== businessCurrency) return null;
    const value = Number(cents);
    if (!Number.isFinite(value)) return null;
    return formatMoney(value / 100, code);
  };

  const hasFeature = (moduleId: string, featureId: string) =>
    enabledFeatureKeys.includes(featureKey(moduleId, featureId));
  const hasContacts = hasFeature("core_crm", "contacts");
  const hasLeads = hasFeature("core_crm", "leads");
  const hasQuotes = hasFeature("core_crm", "quotes");
  const hasProjects = hasFeature("core_crm", "projects");
  const hasExpenses = hasFeature("expenses", "expenses");

  const orTerm = escapeOrValue(search);
  const orPattern = `%${orTerm}%`;
  const singlePattern = likePattern(search);
  const like = likePattern(search);
  const limit = RECORD_SEARCH_GROUP_LIMIT;
  // PostgREST cannot combine parent columns and embedded-table columns in one
  // or() string. Resolve matching customer ids first, then filter the invoice
  // table on its own columns. The lookup is capped, not a full table load.
  const customerLimit = 50;

  const definitions: GroupRead[] = [
    {
      key: "companies",
      label: "Companies",
      read: () =>
        query<{ rows: RecordSearchItem[]; total: number }>(async () => {
          if (!hasContacts) return { data: { rows: [], total: 0 }, error: null };
          const { data, count, error } = await supabase
            .from("companies")
            .select("id, name, website, email", { count: "exact" })
            .eq("tenant_id", tenantId)
            .is("archived_at", null)
            .or(`name.ilike.${orPattern},email.ilike.${orPattern},website.ilike.${orPattern}`)
            .order("updated_at", { ascending: false })
            .order("id", { ascending: false })
            .limit(limit);
          if (error) return { data: null, error };
          const rows = (data ?? []) as Array<{
            id: string;
            name: string;
            website: string | null;
            email: string | null;
          }>;
          return {
            data: {
              rows: rows.map((row) => ({
                id: row.id,
                title: row.name,
                detail: [row.website, row.email].filter(Boolean).join(" · ") || null,
                money: null,
                href: `/companies/${row.id}`,
              })),
              total: count ?? 0,
            },
            error: null,
          };
        }),
    },
    {
      key: "contacts",
      label: "Contacts",
      read: () =>
        query<{ rows: RecordSearchItem[]; total: number }>(async () => {
          if (!hasContacts) return { data: { rows: [], total: 0 }, error: null };
          const { data, count, error } = await supabase
            .from("contacts")
            .select("id, name, email, phone, last_activity_at, company:companies(name)", {
              count: "exact",
            })
            .eq("tenant_id", tenantId)
            .eq("lifecycle", "won")
            .is("deleted_at", null)
            .is("archived_at", null)
            .or(`name.ilike.${orPattern},email.ilike.${orPattern},phone.ilike.${orPattern}`)
            .order("last_activity_at", { ascending: false, nullsFirst: false })
            .order("name", { ascending: true })
            .order("id", { ascending: true })
            .limit(limit);
          if (error) return { data: null, error };
          const rows = (data ?? []) as Array<{
            id: string;
            name: string;
            email: string | null;
            phone: string | null;
            company: Joined<{ name: string | null }>;
          }>;
          return {
            data: {
              rows: rows.map((row) => ({
                id: row.id,
                title: row.name,
                detail: personDetail(row),
                money: null,
                href: `/contacts/${row.id}`,
              })),
              total: count ?? 0,
            },
            error: null,
          };
        }),
    },
    {
      key: "leads",
      label: "Leads",
      read: () =>
        query<{ rows: RecordSearchItem[]; total: number }>(async () => {
          if (!hasLeads) return { data: { rows: [], total: 0 }, error: null };
          const { data, count, error } = await supabase
            .from("contacts")
            .select("id, name, email, phone, created_at, last_activity_at, company:companies(name)", {
              count: "exact",
            })
            .eq("tenant_id", tenantId)
            .in("lifecycle", ["lead", "later", "lost"])
            .is("deleted_at", null)
            .is("archived_at", null)
            .or(`name.ilike.${orPattern},email.ilike.${orPattern},phone.ilike.${orPattern}`)
            .order("created_at", { ascending: false })
            .order("id", { ascending: false })
            .limit(limit);
          if (error) return { data: null, error };
          const rows = (data ?? []) as Array<{
            id: string;
            name: string;
            email: string | null;
            phone: string | null;
            created_at: string;
            company: Joined<{ name: string | null }>;
          }>;
          return {
            data: {
              rows: rows.map((row) => ({
                id: row.id,
                title: row.name,
                detail: personDetail(row),
                money: null,
                href: `/leads/${row.id}`,
              })),
              total: count ?? 0,
            },
            error: null,
          };
        }),
    },
    {
      key: "invoices",
      label: "Invoices",
      read: async () => {
        if (!hasQuotes) return { ok: true, data: { rows: [], total: 0 } };
        const [contactMatches, companyMatches] = await Promise.all([
          query<Array<{ id: string }>>(() =>
            supabase
              .from("contacts")
              .select("id")
              .eq("tenant_id", tenantId)
              .is("deleted_at", null)
              .is("archived_at", null)
              .ilike("name", singlePattern)
              .order("name", { ascending: true })
              .order("id", { ascending: true })
              .limit(customerLimit),
          ),
          query<Array<{ id: string }>>(() =>
            supabase
              .from("companies")
              .select("id")
              .eq("tenant_id", tenantId)
              .is("archived_at", null)
              .ilike("name", singlePattern)
              .order("name", { ascending: true })
              .order("id", { ascending: true })
              .limit(customerLimit),
          ),
        ]);
        if (!contactMatches.ok) return contactMatches;
        if (!companyMatches.ok) return companyMatches;
        const contactIds = contactMatches.data.map((row) => row.id);
        const companyIds = companyMatches.data.map((row) => row.id);
        const invoiceFilters = [`number.ilike.${orPattern}`];
        if (contactIds.length > 0) invoiceFilters.push(`contact_id.in.(${contactIds.join(",")})`);
        if (companyIds.length > 0) invoiceFilters.push(`company_id.in.(${companyIds.join(",")})`);
        return query<{ rows: RecordSearchItem[]; total: number }>(async () => {
          const { data, count, error } = await supabase
            .from("customer_invoices")
            .select(
              "id, number, issue_date, total_cents, currency, contact:contacts(name), company:companies(name)",
              { count: "exact" },
            )
            .eq("tenant_id", tenantId)
            .or(invoiceFilters.join(","))
            .order("issue_date", { ascending: false })
            .order("id", { ascending: false })
            .limit(limit);
          if (error) return { data: null, error };
          const rows = (data ?? []) as Array<{
            id: string;
            number: string;
            issue_date: string | null;
            total_cents: number | string;
            currency: string | null;
            contact: Joined<{ name: string | null }>;
            company: Joined<{ name: string | null }>;
          }>;
          return {
            data: {
              rows: rows.map((row) => ({
                id: row.id,
                title: row.number,
                detail: datedDetail(
                  one(row.contact)?.name ?? one(row.company)?.name ?? null,
                  row.issue_date,
                  timeZone,
                ),
                money: money(row.total_cents, row.currency),
                href: `/invoices/${row.id}`,
              })),
              total: count ?? 0,
            },
            error: null,
          };
        });
      },
    },
    {
      key: "quotes",
      label: "Quotes",
      read: () =>
        query<{ rows: RecordSearchItem[]; total: number }>(async () => {
          if (!hasQuotes) return { data: { rows: [], total: 0 }, error: null };
          const { data, count, error } = await supabase
            .from("quotes")
            .select(
              "id, number, title, created_at, lines:quote_lines(quantity, unit_price_cents), contact:contacts(name)",
              { count: "exact" },
            )
            .eq("tenant_id", tenantId)
            .or(`number.ilike.${orPattern},title.ilike.${orPattern}`)
            .order("created_at", { ascending: false })
            .order("id", { ascending: false })
            .limit(limit);
          if (error) return { data: null, error };
          const rows = (data ?? []) as Array<{
            id: string;
            number: string;
            title: string;
            created_at: string;
            lines: QuoteLine[] | QuoteLine | null;
            contact: Joined<{ name: string | null }>;
          }>;
          return {
            data: {
              rows: rows.map((row) => ({
                id: row.id,
                title: row.title,
                detail: datedDetail(one(row.contact)?.name ?? row.number, row.created_at, timeZone),
                // A quote has no stored currency; its lines are in the business currency.
                money: money(quoteTotalCents(row.lines), businessCurrency),
                href: `/quotes/${row.id}`,
              })),
              total: count ?? 0,
            },
            error: null,
          };
        }),
    },
    {
      key: "expenses",
      label: "Expenses",
      read: () =>
        query<{ rows: RecordSearchItem[]; total: number }>(async () => {
          if (!hasExpenses) return { data: { rows: [], total: 0 }, error: null };
          // The same pattern the invoice list and the spreadsheet use: a plain
          // case-insensitive contains on the stored text, capped in the query.
          const { data, count, error } = await supabase
            .from("expenses")
            .select("id, spent_on, paid_to, amount_cents, currency, category", { count: "exact" })
            .eq("tenant_id", tenantId)
            .or(`paid_to.ilike.${orPattern},note.ilike.${orPattern},category.ilike.${orPattern}`)
            .order("spent_on", { ascending: false })
            .order("id", { ascending: false })
            .limit(limit);
          if (error) return { data: null, error };
          const rows = (data ?? []) as Array<{
            id: string;
            spent_on: string;
            paid_to: string;
            amount_cents: number | string;
            currency: string | null;
            category: string;
          }>;
          return {
            data: {
              rows: rows.map((row) => ({
                id: row.id,
                title: row.paid_to,
                detail: datedDetail(categoryWords(row.category), row.spent_on, timeZone),
                money: money(row.amount_cents, row.currency),
                href: `/expenses?expense=${row.id}`,
              })),
              total: count ?? 0,
            },
            error: null,
          };
        }),
    },
    {
      key: "payments",
      label: "Payments",
      read: async () => {
        if (!hasQuotes) return { ok: true, data: { rows: [], total: 0 } };
        const numberMatches = await query<Array<{ id: string }>>(() =>
          supabase
            .from("customer_invoices")
            .select("id")
            .eq("tenant_id", tenantId)
            .ilike("number", singlePattern)
            .order("issue_date", { ascending: false })
            .order("id", { ascending: false })
            .limit(customerLimit),
        );
        if (!numberMatches.ok) return numberMatches;
        const invoiceIds = numberMatches.data.map((row) => row.id);
        const filters = [`note.ilike.${orPattern}`];
        if (invoiceIds.length > 0) filters.push(`invoice_id.in.(${invoiceIds.join(",")})`);
        return query<{ rows: RecordSearchItem[]; total: number }>(async () => {
          const request = supabase
            .from("customer_invoice_payments")
            .select(
              "id, amount_cents, paid_on, invoice:customer_invoices!inner(id, number, currency, contact:contacts(name), company:companies(name))",
              { count: "exact" },
            )
            .eq("tenant_id", tenantId)
            .or(filters.join(","));
          // Awaiting a PostgREST builder unwraps it to its response type; the
          // builder is what comes back, so the cast restores it.
          const filtered = (await withoutRefunded(supabase, request)) as unknown as typeof request;
          const { data, count, error } = await filtered
            .order("paid_on", { ascending: false })
            .order("id", { ascending: false })
            .limit(limit);
          if (error) return { data: null, error };
          const rows = (data ?? []) as Array<{
            id: string;
            amount_cents: number | string;
            paid_on: string;
            invoice:
              | {
                  id: string;
                  number: string;
                  currency: string | null;
                  contact: Joined<{ name: string | null }>;
                  company: Joined<{ name: string | null }>;
                }
              | Array<{
                  id: string;
                  number: string;
                  currency: string | null;
                  contact: Joined<{ name: string | null }>;
                  company: Joined<{ name: string | null }>;
                }>
              | null;
          }>;
          return {
            data: {
              rows: rows.flatMap((row) => {
                const invoice = one(row.invoice);
                if (!invoice) return [];
                const client = one(invoice.contact)?.name ?? one(invoice.company)?.name ?? null;
                return [
                  {
                    id: row.id,
                    title: invoice.number,
                    detail: datedDetail(client, row.paid_on, timeZone),
                    money: money(row.amount_cents, invoice.currency),
                    href: `/invoices/${invoice.id}`,
                  },
                ];
              }),
              total: count ?? 0,
            },
            error: null,
          };
        });
      },
    },
    {
      key: "projects",
      label: "Projects",
      read: () =>
        query<{ rows: RecordSearchItem[]; total: number }>(async () => {
          if (!hasProjects) return { data: { rows: [], total: 0 }, error: null };
          const { data, count, error } = await supabase
            .from("projects")
            .select("id, name, stage, value_cents, company:companies(name), contact:contacts(name)", {
              count: "exact",
            })
            .eq("tenant_id", tenantId)
            .ilike("name", like)
            .order("updated_at", { ascending: false })
            .order("id", { ascending: false })
            .limit(limit);
          if (error) return { data: null, error };
          const rows = (data ?? []) as Array<{
            id: string;
            name: string;
            stage: ProjectStage;
            value_cents: number | string | null;
            company: Joined<{ name: string | null }>;
            contact: Joined<{ name: string | null }>;
          }>;
          return {
            data: {
              rows: rows.map((row) => {
                const client = one(row.company)?.name ?? one(row.contact)?.name ?? null;
                const stage = projectStageLabel(row.stage);
                return {
                  id: row.id,
                  title: row.name,
                  detail: client ? `${client} · ${stage}` : stage,
                  money: money(row.value_cents, businessCurrency),
                  href: `/projects/${row.id}`,
                };
              }),
              total: count ?? 0,
            },
            error: null,
          };
        }),
    },
  ];

  const enabled = definitions.filter((definition) => {
    if (definition.key === "contacts" || definition.key === "companies") return hasContacts;
    if (definition.key === "leads") return hasLeads;
    if (definition.key === "invoices" || definition.key === "quotes" || definition.key === "payments") {
      return hasQuotes;
    }
    if (definition.key === "expenses") return hasExpenses;
    return hasProjects;
  });

  const results = await Promise.all(
    enabled.map(async (definition) => ({ definition, result: await definition.read() })),
  );
  for (const entry of results) {
    if (!entry.result.ok) return entry.result;
  }

  const groups: RecordSearchGroup[] = [];
  let total = 0;
  for (const entry of results) {
    if (!entry.result.ok) return entry.result;
    if (entry.result.data.total > 0) {
      groups.push({
        key: entry.definition.key,
        label: entry.definition.label,
        total: entry.result.data.total,
        items: sortRecordItems(entry.result.data.rows, search),
        seeAllHref: recordSeeAllHref(entry.definition.key, search),
      });
    }
    total += entry.result.data.total;
  }

  return { ok: true, data: { query: search, groups, total } };
}
