import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import { escapeOrValue } from "@/lib/utils/postgrest";
import type { LeadTab } from "@/lib/leads";
import { query, type Result } from "./result";

export type LeadFilters = {
  search?: string;
  source?: string;
  stage?: string;
  owner?: string;
  due?: "today" | "overdue" | "none";
};

export type LeadListOptions = LeadFilters & {
  tab: LeadTab;
  today: string;
  limit: number;
  offset: number;
};

export type LeadRow = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  source: string;
  lifecycle: string;
  later_until: string | null;
  won_at: string | null;
  lost_at: string | null;
  last_activity_at: string | null;
  created_at: string;
  company_name: string | null;
  card_id: string | null;
  stage_id: string | null;
  stage_name: string | null;
  next_action: string | null;
  action_due: string | null;
  action_owner: string | null;
};

type ContactRow = Omit<
  LeadRow,
  "company_name" | "card_id" | "stage_id" | "stage_name" | "next_action" | "action_due" | "action_owner"
> & {
  companies: { name: string } | { name: string }[] | null;
};

type CardRow = {
  id: string;
  contact_id: string;
  stage_id: string;
  next_action: string | null;
  action_due: string | null;
  action_owner: string | null;
  stage: { name: string } | { name: string }[] | null;
};

function firstName(value: { name: string } | { name: string }[] | null): string | null {
  if (Array.isArray(value)) return value[0]?.name ?? null;
  return value?.name ?? null;
}

/**
 * The contact ids a card filter keeps. A stage, owner or due filter lives on
 * the card, so the list asks the cards first and then reads those people.
 */
async function cardFilterIds(
  supabase: SupabaseClient,
  tenantId: string,
  filters: LeadFilters & { today: string },
): Promise<Result<string[] | null>> {
  if (!filters.stage && !filters.owner && !filters.due) return { ok: true, data: null };

  return query<string[]>(async () => {
    let request = supabase
      .from("opportunities")
      .select("contact_id")
      .eq("tenant_id", tenantId);
    if (filters.stage) request = request.eq("stage_id", filters.stage);
    if (filters.owner) request = request.eq("action_owner", filters.owner);
    if (filters.due === "today") request = request.eq("action_due", filters.today);
    if (filters.due === "overdue") request = request.lt("action_due", filters.today);
    if (filters.due === "none") request = request.is("action_due", null);
    const { data, error } = await request;
    if (error) return { data: null, error };
    return {
      data: [...new Set((data ?? []).map((row: { contact_id: string }) => row.contact_id))],
      error: null,
    };
  });
}

/** The list of leads, with the card fields the table shows. */
export async function listLeads(
  supabase: SupabaseClient,
  tenantId: string,
  options: LeadListOptions,
): Promise<Result<{ rows: LeadRow[]; total: number }>> {
  const openScope = options.tab === "open" || options.tab === "all";
  const ids = openScope
    ? await cardFilterIds(supabase, tenantId, options)
    : ({ ok: true, data: null } as Result<string[] | null>);
  if (!ids.ok) return ids;
  if (ids.data && ids.data.length === 0) return { ok: true, data: { rows: [], total: 0 } };

  const contacts = await query<{ rows: ContactRow[]; total: number }>(async () => {
    let request = supabase
      .from("contacts")
      .select(
        "id, name, phone, email, source, lifecycle, later_until, won_at, lost_at, last_activity_at, created_at, companies(name)",
        { count: "exact" },
      )
      .eq("tenant_id", tenantId)
      .is("deleted_at", null);

    // The page tab says Open; the stored lifecycle value is lead.
    if (options.tab !== "all") {
      request = request.eq("lifecycle", options.tab === "open" ? "lead" : options.tab);
    }
    if (options.source) request = request.eq("source", options.source);
    if (ids.data) request = request.in("id", ids.data);
    if (options.search?.trim()) {
      const term = escapeOrValue(options.search.trim());
      request = request.or(`name.ilike.%${term}%,phone.ilike.%${term}%,email.ilike.%${term}%`);
    }

    const response = await request
      .order("created_at", { ascending: false })
      .range(options.offset, options.offset + options.limit - 1);
    return {
      data: { rows: (response.data ?? []) as unknown as ContactRow[], total: response.count ?? 0 },
      error: response.error,
    };
  });

  if (!contacts.ok) return contacts;

  const { rows, total } = contacts.data;
  if (rows.length === 0) return { ok: true, data: { rows: [], total } };

  const cards = await query<CardRow[]>(async () => {
    const { data, error } = await supabase
      .from("opportunities")
      .select("id, contact_id, stage_id, next_action, action_due, action_owner, stage:pipeline_stages(name)")
      .eq("tenant_id", tenantId)
      .in(
        "contact_id",
        // The page holds at most 50 people, so this list is small.
        rows.map((row) => row.id),
      )
      .order("updated_at", { ascending: false });
    return { data: (data ?? []) as unknown as CardRow[], error };
  });
  if (!cards.ok) return cards;

  const byContact = new Map<string, CardRow>();
  for (const card of cards.data) {
    if (!byContact.has(card.contact_id)) byContact.set(card.contact_id, card);
  }

  return {
    ok: true,
    data: {
      rows: rows.map((row) => {
        const card = byContact.get(row.id);
        return {
          ...row,
          company_name: firstName(row.companies),
          card_id: card?.id ?? null,
          stage_id: card?.stage_id ?? null,
          stage_name: firstName(card?.stage ?? null),
          next_action: card?.next_action ?? null,
          action_due: card?.action_due ?? null,
          action_owner: card?.action_owner ?? null,
        };
      }),
      total,
    },
  };
}

/** One row per tab, counted by the database. */
export async function leadTabCounts(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<Result<Record<LeadTab, number>>> {
  const count = async (tab: LeadTab): Promise<Result<number>> =>
    query<number>(async () => {
      let request = supabase
        .from("contacts")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tenantId)
        .is("deleted_at", null);
      if (tab !== "all") request = request.eq("lifecycle", tab === "open" ? "lead" : tab);
      const { count: total, error } = await request;
      return { data: total, error };
    });

  const [open, later, won, lost, all] = await Promise.all([
    count("open"),
    count("later"),
    count("won"),
    count("lost"),
    count("all"),
  ]);
  const failed = [open, later, won, lost, all].find((result) => !result.ok);
  if (failed && !failed.ok) return failed;

  return {
    ok: true,
    data: {
      open: open.ok ? open.data : 0,
      later: later.ok ? later.data : 0,
      won: won.ok ? won.data : 0,
      lost: lost.ok ? lost.data : 0,
      all: all.ok ? all.data : 0,
    },
  };
}

/**
 * Open leads whose next step is due today or earlier. A lead with no date is
 * stored and quiet, so it never adds to this number.
 */
export async function countLeadsNeedingAttention(
  supabase: SupabaseClient,
  tenantId: string,
  today: string,
): Promise<Result<number>> {
  return query<number>(async () => {
    const { count, error } = await supabase
      .from("opportunities")
      .select("id, contacts!inner(deleted_at)", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .lte("action_due", today)
      .is("contacts.deleted_at", null);
    return { data: count, error };
  });
}

/** The person, the card and the company name for one lead page. */
export type LeadDetail = LeadRow & {
  notes: string | null;
  company_id: string | null;
  lost_reason: string | null;
};

type ContactDetailRow = Omit<
  LeadDetail,
  "company_name" | "card_id" | "stage_id" | "stage_name" | "next_action" | "action_due" | "action_owner"
> & {
  companies: { name: string } | { name: string }[] | null;
};

/** One lead. A deleted person, or another tenant's person, reads as nothing. */
export async function getLead(
  supabase: SupabaseClient,
  tenantId: string,
  leadId: string,
): Promise<Result<LeadDetail | null>> {
  const contact = await query<ContactDetailRow | null>(() =>
    supabase
      .from("contacts")
      .select(
        "id, name, phone, email, source, lifecycle, later_until, won_at, lost_at, lost_reason, last_activity_at, created_at, notes, company_id, companies(name)",
      )
      .eq("tenant_id", tenantId)
      .eq("id", leadId)
      .is("deleted_at", null)
      .maybeSingle(),
  );
  if (!contact.ok) return contact;
  if (!contact.data) return { ok: true, data: null };

  const cards = await query<CardRow[]>(() =>
    supabase
      .from("opportunities")
      .select("id, contact_id, stage_id, next_action, action_due, action_owner, stage:pipeline_stages(name)")
      .eq("tenant_id", tenantId)
      .eq("contact_id", leadId)
      .order("updated_at", { ascending: false })
      .limit(1),
  );
  if (!cards.ok) return { ok: false, error: cards.error };

  const card = cards.data[0];
  return {
    ok: true,
    data: {
      ...contact.data,
      company_name: firstName(contact.data.companies),
      card_id: card?.id ?? null,
      stage_id: card?.stage_id ?? null,
      stage_name: firstName(card?.stage ?? null),
      next_action: card?.next_action ?? null,
      action_due: card?.action_due ?? null,
      action_owner: card?.action_owner ?? null,
    },
  };
}

/** The most a lead note may hold, in characters. */
export const LEAD_NOTE_MAX = 2000;

/**
 * Saves the one note on the lead. An empty note clears it. The lead keeps one
 * note field, so a save replaces the text the page showed.
 */
export async function saveLeadNote(
  supabase: SupabaseClient,
  tenantId: string,
  leadId: string,
  note: string,
): Promise<Result<string | null>> {
  const text = note.trim();
  if (text.length > LEAD_NOTE_MAX) {
    return {
      ok: false,
      error: new AppError("CRM_VALIDATION_FAILED", { detail: { field: "note" } }),
    };
  }

  const saved = await query<{ notes: string | null } | null>(() =>
    supabase
      .from("contacts")
      .update({ notes: text || null, updated_at: new Date().toISOString() })
      .eq("tenant_id", tenantId)
      .eq("id", leadId)
      .is("deleted_at", null)
      .select("notes")
      .maybeSingle(),
  );
  if (!saved.ok) return saved;
  if (!saved.data) {
    return { ok: false, error: new AppError("CRM_CONTACT_SAVE_FAILED") };
  }
  return { ok: true, data: saved.data.notes };
}

export async function listLeadSources(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<Result<Array<{ key: string; label: string }>>> {
  return query<Array<{ key: string; label: string }>>(() =>
    supabase
      .from("lead_sources")
      .select("key, label")
      .eq("tenant_id", tenantId)
      .eq("is_active", true)
      .order("position", { ascending: true }),
  );
}
