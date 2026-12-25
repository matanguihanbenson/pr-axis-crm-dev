import type { SupabaseClient } from "@supabase/supabase-js";
import { escapeOrValue } from "@/lib/utils/postgrest";
import { listCompanyChoices } from "./companies";
import { listContactChoices } from "./contacts";
import { query, queryPage, type Result } from "./result";

/** The most open rows one page reads. The summary count still covers them all. */
export const FOLLOW_UP_LIMIT = 200;

export type FollowUpRow = {
  id: string;
  title: string;
  due_date: string | null;
  owner: string | null;
  contact: { id: string; name: string } | null;
  company: { id: string; name: string } | null;
  stage: string | null;
  opportunity: { id: string; title: string } | null;
};

/** The name of each column the search reads, so a term matches any of them. */
function searchFilter(term: string, contactIds: string[], companyIds: string[]): string {
  const value = escapeOrValue(term);
  const parts = [`title.ilike.%${value}%`];
  if (contactIds.length > 0) parts.push(`contact_id.in.(${contactIds.join(",")})`);
  if (companyIds.length > 0) parts.push(`company_id.in.(${companyIds.join(",")})`);
  return parts.join(",");
}

/**
 * Open tasks in one place. A row may carry a person, a company or both, and the
 * stage comes from the deal the task belongs to. The search reads the task
 * title, the person's name and the company's name.
 */
export async function listFollowUps(
  supabase: SupabaseClient,
  tenantId: string,
  {
    today,
    ownerId,
    search,
    due,
  }: {
    today: string;
    ownerId?: string | null;
    search?: string | null;
    due?: "today" | null;
  },
): Promise<Result<{ rows: FollowUpRow[]; total: number; overdue: number }>> {
  const term = search?.trim().slice(0, 80) ?? "";
  const [contacts, companies] = term
    ? await Promise.all([
        listContactChoices(supabase, tenantId, term),
        listCompanyChoices(supabase, tenantId, term),
      ])
    : [null, null];
  if (contacts && !contacts.ok) return contacts;
  if (companies && !companies.ok) return companies;

  const contactIds = contacts?.ok ? contacts.data.map((row) => row.id) : [];
  const companyIds = companies?.ok ? companies.data.map((row) => row.id) : [];

  const [page, overdue] = await Promise.all([
    queryPage(() => {
      let request = supabase
        .from("tasks")
        .select(
          "id,title,due_date,owner,contact:contacts(id,name),company:companies(id,name),opportunity:opportunities(id,title,stage:pipeline_stages(name))",
          { count: "exact" },
        )
        .eq("tenant_id", tenantId)
        .eq("status", "open");
      if (ownerId) request = request.eq("owner", ownerId);
      if (due === "today") request = request.lte("due_date", today);
      if (term) request = request.or(searchFilter(term, contactIds, companyIds));
      return request
        .order("due_date", { nullsFirst: false })
        .order("id")
        .range(0, FOLLOW_UP_LIMIT - 1)
        .returns<
          Array<Omit<FollowUpRow, "stage"> & {
            opportunity: { id: string; title: string; stage: { name: string } | null } | null;
          }>
        >();
    }),
    query<number>(async () => {
      let request = supabase
        .from("tasks")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tenantId)
        .eq("status", "open")
        .lt("due_date", today);
      if (ownerId) request = request.eq("owner", ownerId);
      const { count, error } = await request;
      return { data: count, error };
    }),
  ]);

  if (!page.ok) return page;
  if (!overdue.ok) return overdue;

  const rows = page.data.rows.map((row) => ({
    id: row.id,
    title: row.title,
    due_date: row.due_date,
    owner: row.owner,
    contact: row.contact,
    company: row.company,
    stage: row.opportunity?.stage?.name ?? null,
    opportunity: row.opportunity ? { id: row.opportunity.id, title: row.opportunity.title } : null,
  }));

  return { ok: true, data: { rows, total: page.data.total, overdue: overdue.data } };
}
