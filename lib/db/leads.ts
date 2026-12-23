import type { SupabaseClient } from "@supabase/supabase-js";
import { TODAY_CARD_LIMIT } from "@/lib/dashboard-today-card";
import { AppError } from "@/lib/errors";
import { logHealthEvent } from "@/lib/errors/log";
import { escapeOrValue } from "@/lib/utils/postgrest";
import { createCompany } from "./companies";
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
  sort?: string;
  dir?: "asc" | "desc";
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
  notes: string | null;
  company_name: string | null;
  company_id: string | null;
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
        "id, name, phone, email, source, lifecycle, later_until, won_at, lost_at, last_activity_at, created_at, notes, company_id, companies(name)",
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
      const companyMatches = await supabase
        .from("companies")
        .select("id")
        .eq("tenant_id", tenantId)
        .ilike("name", `%${options.search.trim()}%`);
      const companyIds = (companyMatches.data ?? []).map((row: { id: string }) => row.id);
      const companyFilter = companyIds.length > 0 ? `,company_id.in.(${companyIds.join(",")})` : "";
      request = request.or(
        `name.ilike.%${term}%,phone.ilike.%${term}%,email.ilike.%${term}%${companyFilter}`,
      );
    }

    // Only the person columns have a server order. The card columns are joined
    // after the page is read, so they are not sortable.
    const sortColumn =
      options.sort === "name"
        ? "name"
        : options.sort === "source"
          ? "source"
          : options.sort === "activity"
            ? "last_activity_at"
            : options.sort === "came"
              ? "created_at"
              : null;
    const ascending = options.dir
      ? options.dir === "asc"
      : options.tab === "later";
    request = sortColumn
      ? request.order(sortColumn, { ascending, nullsFirst: false })
      : options.tab === "later"
        ? request.order("later_until", { ascending: true, nullsFirst: false })
        : request.order("created_at", { ascending: false });

    const response = await request.range(options.offset, options.offset + options.limit - 1);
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

/**
 * Moves every Later lead whose revisit date has passed back to Open with a new
 * card. It runs on the Leads and Pipeline page load, so no scheduler is needed.
 */
export async function pickUpLaterLeads(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<void> {
  const result = await query<number>(() => supabase.rpc("pick_up_later_leads"));
  if (!result.ok) {
    await logHealthEvent(supabase, result.error, { tenantId, module: "leads" });
  }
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

export type LeadToAnswerRow = {
  id: string;
  name: string;
  since: string;
};

type RawLeadToAnswer = {
  id: string;
  name: string;
  created_at: string;
  last_activity_at: string | null;
};

/**
 * Leads that still wait for a first reply or any contact, older than a day.
 * The waiting and not-contacted rules match the Leads tabs: open leads only,
 * replied false or no messages at all. The count is the whole set; only the
 * three longest waits come back.
 */
export async function getLeadsToAnswer(
  supabase: SupabaseClient,
  tenantId: string,
  now: Date = new Date(),
): Promise<Result<{ total: number; rows: LeadToAnswerRow[] }>> {
  const cutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();

  async function readPart(replied: boolean, noMessages: boolean) {
    return query<{ rows: RawLeadToAnswer[]; total: number }>(async () => {
      let request = supabase
        .from("contacts")
        .select("id, name, created_at, last_activity_at, messages()", { count: "exact" })
        .eq("tenant_id", tenantId)
        .eq("lifecycle", "lead")
        .eq("replied", replied)
        .is("deleted_at", null)
        .is("archived_at", null)
        .or(`last_activity_at.lt.${cutoff},and(last_activity_at.is.null,created_at.lt.${cutoff})`);
      if (noMessages) request = request.is("messages", null);
      const { data, count, error } = await request
        .order("last_activity_at", { ascending: true, nullsFirst: true })
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .limit(TODAY_CARD_LIMIT);
      return {
        data: { rows: (data ?? []) as unknown as RawLeadToAnswer[], total: count ?? 0 },
        error,
      };
    });
  }

  const [noReply, noContact] = await Promise.all([readPart(false, false), readPart(true, true)]);
  if (!noReply.ok) return noReply;
  if (!noContact.ok) return noContact;

  const rows = [...noReply.data.rows, ...noContact.data.rows]
    .map((row) => ({
      id: row.id,
      name: row.name,
      since: row.last_activity_at ?? row.created_at,
    }))
    .sort((left, right) => left.since.localeCompare(right.since) || left.id.localeCompare(right.id))
    .slice(0, TODAY_CARD_LIMIT);

  return {
    ok: true,
    data: { total: noReply.data.total + noContact.data.total, rows },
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
      .select("id, contacts!inner(lifecycle, deleted_at)", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .eq("contacts.lifecycle", "lead")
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

/**
 * Adds one more line to the contact's note field. The add-note automation step
 * uses the same notes path as the lead screen, so it keeps the 2000 character
 * limit and the tenant filter.
 */
export async function appendLeadNote(
  supabase: SupabaseClient,
  tenantId: string,
  leadId: string,
  note: string,
): Promise<Result<string | null>> {
  const existing = await query<{ notes: string | null } | null>(() =>
    supabase
      .from("contacts")
      .select("notes")
      .eq("tenant_id", tenantId)
      .eq("id", leadId)
      .is("deleted_at", null)
      .maybeSingle<{ notes: string | null }>(),
  );
  if (!existing.ok) return existing;
  if (!existing.data) {
    return { ok: false, error: new AppError("CRM_CONTACT_SAVE_FAILED") };
  }
  const added = note.trim();
  const current = existing.data.notes?.trim() ?? "";
  const combined = current ? `${current}\n${added}` : added;
  return saveLeadNote(supabase, tenantId, leadId, combined);
}

/** Marks one open lead won and returns the company that received it. */
export async function winLead(
  supabase: SupabaseClient,
  leadId: string,
  company: { id: string | null; name: string | null; phone: string | null; email: string | null },
): Promise<Result<string | null>> {
  return query<string | null>(async () => {
    const { data, error } = await supabase.rpc("win_lead", {
      p_contact_id: leadId,
      p_company_id: company.id,
      p_company_name: company.id ? null : company.name,
      p_company_phone: company.phone,
      p_company_email: company.email,
    });
    return { data: (data as string | null) ?? null, error };
  });
}

/** Closes one open lead as lost or later. The note is kept with the reason. */
export async function closeLead(
  supabase: SupabaseClient,
  leadId: string,
  state: "lost" | "later",
  reason: string | null,
  laterUntil: string | null,
  note: string | null,
): Promise<Result<null>> {
  return query<null>(async () => {
    const { error } = await supabase.rpc("close_lead", {
      p_contact_id: leadId,
      p_state: state,
      p_reason: reason,
      p_later_until: laterUntil,
      p_note: note,
    });
    return { data: null, error };
  });
}

/** Puts a won, lost or later lead back on the Open tab. */
export async function reopenLead(
  supabase: SupabaseClient,
  leadId: string,
): Promise<Result<null>> {
  return query<null>(async () => {
    const { error } = await supabase.rpc("reopen_lead", { p_contact_id: leadId });
    return { data: null, error };
  });
}

export type LeadEdit = {
  name: string;
  phone: string;
  email: string;
  company: string;
  notes: string;
};

/**
 * Saves the fields the Add panel collects. The source never changes. A phone or
 * email that belongs to another person comes back beside that field.
 */
export async function updateLead(
  supabase: SupabaseClient,
  tenantId: string,
  leadId: string,
  input: LeadEdit,
): Promise<Result<{ companyName: string | null }>> {
  const phone = input.phone.trim();
  const email = input.email.trim().toLowerCase();
  const [samePhone, sameEmail] = await Promise.all([
    query<string[]>(async () => {
      const { data, error } = await supabase
        .from("contacts")
        .select("id")
        .eq("tenant_id", tenantId)
        .eq("phone", phone)
        .neq("id", leadId)
        .is("deleted_at", null);
      return { data: (data ?? []).map((row: { id: string }) => row.id), error };
    }),
    email
      ? query<string[]>(async () => {
          const { data, error } = await supabase
            .from("contacts")
            .select("id")
            .eq("tenant_id", tenantId)
            .ilike("email", email)
            .neq("id", leadId)
            .is("deleted_at", null);
          return { data: (data ?? []).map((row: { id: string }) => row.id), error };
        })
      : Promise.resolve({ ok: true, data: [] } as Result<string[]>),
  ]);
  if (!samePhone.ok) return samePhone;
  if (!sameEmail.ok) return sameEmail;
  if (samePhone.data.length > 0 || sameEmail.data.length > 0) {
    const field = samePhone.data.length > 0 ? "phone" : "email";
    return {
      ok: false,
      error: new AppError("CRM_VALIDATION_FAILED", { detail: { field } }),
    };
  }

  let companyId: string | null = null;
  let companyName: string | null = null;
  const name = input.company.trim();
  if (name) {
    const company = await createCompany(supabase, tenantId, { name });
    if (!company.ok) return company;
    companyId = company.data.company.id;
    companyName = company.data.company.name;
  }

  const saved = await query<{ id: string } | null>(async () => {
    const { data, error } = await supabase
      .from("contacts")
      .update({
        name: input.name.trim(),
        phone,
        email: email || null,
        notes: input.notes.trim() || null,
        company_id: companyId,
        updated_at: new Date().toISOString(),
      })
      .eq("tenant_id", tenantId)
      .eq("id", leadId)
      .is("deleted_at", null)
      .select("id")
      .maybeSingle();
    return { data, error };
  });
  if (!saved.ok) return saved;
  if (!saved.data) return { ok: false, error: new AppError("CRM_CONTACT_SAVE_FAILED") };
  return { ok: true, data: { companyName } };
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
