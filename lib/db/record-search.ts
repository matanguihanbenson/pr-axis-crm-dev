import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { featureKey } from "@/lib/modules";
import {
  RECORD_SEARCH_GROUP_LIMIT,
  RECORD_SEARCH_MAX_QUERY,
  RECORD_SEARCH_MIN,
  type RecordSearch,
  type RecordSearchGroup,
  type RecordSearchItem,
} from "@/lib/record-search";
import { escapeLikePattern, escapeOrValue } from "@/lib/utils/postgrest";
import { query, type Result } from "./result";

type Joined<T> = T | T[] | null;

type GroupRow = RecordSearchItem;

type GroupRead = {
  key: RecordSearchGroup["key"];
  label: string;
  read: () => Promise<Result<{ rows: GroupRow[]; total: number }>>;
};

function one<T>(value: Joined<T>): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

function likePattern(term: string): string {
  return `%${escapeLikePattern(term)}%`;
}

function contactDetail(email: string | null, phone: string | null): string | null {
  const parts = [email, phone].filter((part): part is string => Boolean(part));
  return parts.length > 0 ? parts.join(" · ") : null;
}

/**
 * Searches the signed-in business's own records for the global search overlay.
 * Every read carries the tenant id, skips deleted or archived rows, filters to
 * records the plan's enabled features allow, and caps each group in the query
 * itself. Each group count is the database's exact count, not the fetched rows.
 */
export async function searchBusinessRecords(
  supabase: SupabaseClient,
  tenantId: string,
  rawQuery: string,
  enabledFeatureKeys: readonly string[],
): Promise<Result<RecordSearch>> {
  const search = rawQuery.trim().slice(0, RECORD_SEARCH_MAX_QUERY);
  if (search.length < RECORD_SEARCH_MIN) {
    return { ok: true, data: { query: search, groups: [], total: 0 } };
  }

  const hasFeature = (moduleId: string, featureId: string) =>
    enabledFeatureKeys.includes(featureKey(moduleId, featureId));
  const hasContacts = hasFeature("core_crm", "contacts");
  const hasDeals = hasFeature("core_crm", "pipeline");
  const hasQuotes = hasFeature("core_crm", "quotes");
  const hasServices = hasFeature("core_crm", "services");

  const orTerm = escapeOrValue(search);
  const orPattern = `%${orTerm}%`;
  const singlePattern = likePattern(search);
  const limit = RECORD_SEARCH_GROUP_LIMIT;
  // PostgREST cannot combine parent columns and embedded-table columns in one
  // or() string. Resolve matching customer ids first, then filter the invoice
  // table on its own columns. The lookup is capped, not a full table load.
  const customerLimit = 50;

  const definitions: GroupRead[] = [
    {
      key: "contacts",
      label: "Contacts",
      read: () =>
        query<{ rows: GroupRow[]; total: number }>(async () => {
          const { data, count, error } = await supabase
            .from("contacts")
            .select("id, name, email, phone", { count: "exact" })
            .eq("tenant_id", tenantId)
            .is("deleted_at", null)
            .is("archived_at", null)
            .or(`name.ilike.${orPattern},email.ilike.${orPattern},phone.ilike.${orPattern}`)
            .order("name", { ascending: true })
            .order("id", { ascending: true })
            .limit(limit);
          if (error) return { data: null, error };
          const rows = (data ?? []) as Array<{
            id: string;
            name: string;
            email: string | null;
            phone: string | null;
          }>;
          return {
            data: {
              rows: rows.map((row) => ({
                id: row.id,
                title: row.name,
                detail: contactDetail(row.email, row.phone),
                href: `/contacts/${row.id}`,
              })),
              total: count ?? 0,
            },
            error: null,
          };
        }),
    },
    {
      key: "companies",
      label: "Companies",
      read: () =>
        query<{ rows: GroupRow[]; total: number }>(async () => {
          if (!hasContacts) return { data: { rows: [], total: 0 }, error: null };
          const { data, count, error } = await supabase
            .from("companies")
            .select("id, name", { count: "exact" })
            .eq("tenant_id", tenantId)
            .is("archived_at", null)
            .ilike("name", singlePattern)
            .order("name", { ascending: true })
            .order("id", { ascending: true })
            .limit(limit);
          if (error) return { data: null, error };
          const rows = (data ?? []) as Array<{ id: string; name: string }>;
          return {
            data: {
              rows: rows.map((row) => ({
                id: row.id,
                title: row.name,
                detail: null,
                href: `/companies/${row.id}`,
              })),
              total: count ?? 0,
            },
            error: null,
          };
        }),
    },
    {
      key: "deals",
      label: "Deals",
      read: () =>
        query<{ rows: GroupRow[]; total: number }>(async () => {
          if (!hasDeals) return { data: { rows: [], total: 0 }, error: null };
          const { data, count, error } = await supabase
            .from("opportunities")
            .select("id, title", { count: "exact" })
            .eq("tenant_id", tenantId)
            .is("archived_at", null)
            .is("deleted_at", null)
            .ilike("title", singlePattern)
            .order("updated_at", { ascending: false })
            .order("id", { ascending: false })
            .limit(limit);
          if (error) return { data: null, error };
          const rows = (data ?? []) as Array<{ id: string; title: string }>;
          return {
            data: {
              rows: rows.map((row) => ({
                id: row.id,
                title: row.title,
                detail: null,
                href: `/pipeline/${row.id}`,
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
        return query<{ rows: GroupRow[]; total: number }>(async () => {
          const { data, count, error } = await supabase
            .from("customer_invoices")
            .select("id, number, contact:contacts(name), company:companies(name)", {
              count: "exact",
            })
            .eq("tenant_id", tenantId)
            .or(invoiceFilters.join(","))
            .order("created_at", { ascending: false })
            .order("id", { ascending: false })
            .limit(limit);
          if (error) return { data: null, error };
          const rows = (data ?? []) as Array<{
            id: string;
            number: string;
            contact: Joined<{ name: string | null }>;
            company: Joined<{ name: string | null }>;
          }>;
          return {
            data: {
              rows: rows.map((row) => ({
                id: row.id,
                title: row.number,
                detail: one(row.contact)?.name ?? one(row.company)?.name ?? null,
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
        query<{ rows: GroupRow[]; total: number }>(async () => {
          if (!hasQuotes) return { data: { rows: [], total: 0 }, error: null };
          const { data, count, error } = await supabase
            .from("quotes")
            .select("id, number, title", { count: "exact" })
            .eq("tenant_id", tenantId)
            .or(`number.ilike.${orPattern},title.ilike.${orPattern}`)
            .order("created_at", { ascending: false })
            .order("id", { ascending: false })
            .limit(limit);
          if (error) return { data: null, error };
          const rows = (data ?? []) as Array<{ id: string; number: string; title: string }>;
          return {
            data: {
              rows: rows.map((row) => ({
                id: row.id,
                title: row.title,
                detail: row.number,
                href: `/quotes/${row.id}`,
              })),
              total: count ?? 0,
            },
            error: null,
          };
        }),
    },
    {
      key: "services",
      label: "Services",
      read: () =>
        query<{ rows: GroupRow[]; total: number }>(async () => {
          if (!hasServices) return { data: { rows: [], total: 0 }, error: null };
          const { data, count, error } = await supabase
            .from("services")
            .select("id, name", { count: "exact" })
            .eq("tenant_id", tenantId)
            .ilike("name", singlePattern)
            .order("is_active", { ascending: false })
            .order("name", { ascending: true })
            .order("id", { ascending: true })
            .limit(limit);
          if (error) return { data: null, error };
          const rows = (data ?? []) as Array<{ id: string; name: string }>;
          return {
            data: {
              rows: rows.map((row) => ({
                id: row.id,
                title: row.name,
                detail: null,
                href: `/services?service=${encodeURIComponent(row.id)}`,
              })),
              total: count ?? 0,
            },
            error: null,
          };
        }),
    },
  ];

  const enabled = definitions.filter((definition) => {
    if (definition.key === "contacts" || definition.key === "companies") return hasContacts;
    if (definition.key === "deals") return hasDeals;
    if (definition.key === "invoices" || definition.key === "quotes") return hasQuotes;
    return hasServices;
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
        items: entry.result.data.rows,
      });
    }
    total += entry.result.data.total;
  }

  return { ok: true, data: { query: search, groups, total } };
}
