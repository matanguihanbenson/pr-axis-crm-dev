import type { SupabaseClient } from "@supabase/supabase-js";
import { MODULES } from "@/lib/modules";
import { AppError } from "@/lib/errors";
import type { Contact } from "./types";
import {
  contactMonthStart,
  contactQuietCutoff,
  contactStripWindow,
  type ContactStripFilter,
} from "@/lib/contacts-list";
import { mapSqlAuditFailure } from "./audit";
import { getContactsStripSummary } from "./contacts-summary";
import { escapeLikePattern, escapeOrValue } from "@/lib/utils/postgrest";
import { query, type Result } from "./result";
import { fireAutomationTrigger } from "@/lib/automations-hooks";

export type ContactFilters = {
  search?: string;
  lifecycle?: Contact["lifecycle"];
  companyId?: string;
  tag?: string;
  includeDeleted?: boolean;
  includeArchived?: boolean;
  onlyArchived?: boolean;
  filter?: ContactStripFilter | null;
  today?: string;
  timeZone?: string;
  owedContactIds?: readonly string[];
};

type PreparedContactFilters = ContactListOptions & {
  createdFrom?: string;
  createdBefore?: string;
  owedIds?: readonly string[];
};

export type ContactListOptions = ContactFilters & {
  limit?: number;
  offset?: number;
};

type ContactFilterRequest = {
  is(column: string, value: null): ContactFilterRequest;
  not(column: string, operator: string, value: null): ContactFilterRequest;
  eq(column: string, value: string): ContactFilterRequest;
  contains(column: string, value: string[]): ContactFilterRequest;
  in(column: string, values: readonly string[]): ContactFilterRequest;
  gte(column: string, value: string): ContactFilterRequest;
  lt(column: string, value: string): ContactFilterRequest;
  or(filter: string): ContactFilterRequest;
};

async function prepareContactFilters(
  supabase: SupabaseClient,
  tenantId: string,
  filters: ContactFilters,
): Promise<Result<PreparedContactFilters>> {
  if (!filters.filter) return { ok: true, data: filters };
  const live: ContactFilters = {
    ...filters,
    lifecycle: "won",
    includeDeleted: false,
    includeArchived: false,
    onlyArchived: false,
  };
  if (filters.filter === "new") {
    const monthStart = contactMonthStart(
      filters.today ?? new Date().toISOString().slice(0, 10),
      filters.timeZone ?? "Asia/Manila",
    );
    return { ok: true, data: { ...live, createdFrom: monthStart } };
  }
  if (filters.filter === "quiet") {
    const cutoff = contactQuietCutoff(filters.today ?? new Date().toISOString().slice(0, 10));
    const people = await query<Array<{ id: string; last_activity_at: string | null }>>(() =>
      supabase
        .from("contacts")
        .select("id, last_activity_at")
        .eq("tenant_id", tenantId)
        .is("deleted_at", null)
        .is("archived_at", null)
        .limit(1000),
    );
    if (!people.ok) return people;
    const ids = people.data
      .filter((row) => !row.last_activity_at || row.last_activity_at.slice(0, 10) < cutoff)
      .map((row) => row.id);
    return { ok: true, data: { ...live, owedIds: ids } };
  }
  if (filters.filter === "owed") {
    let ids = filters.owedContactIds;
    if (!ids) {
      const summary = await getContactsStripSummary(supabase, tenantId, {
        today: filters.today ?? new Date().toISOString().slice(0, 10),
        timeZone: filters.timeZone ?? "Asia/Manila",
      });
      if (!summary.ok) return { ok: false, error: summary.error };
      ids = summary.data.owedContactIds;
    }
    return { ok: true, data: { ...live, owedIds: ids } };
  }
  return { ok: true, data: live };
}

export function contactSearchOrFilter(
  search: string,
  companyIds: readonly string[] = [],
): string {
  const term = escapeOrValue(search.trim());
  const parts = [
    `name.ilike.%${term}%`,
    `phone.ilike.%${term}%`,
    `email.ilike.%${term}%`,
  ];
  if (companyIds.length > 0) parts.push(`company_id.in.(${companyIds.join(",")})`);
  return parts.join(",");
}

function applyContactFilters<T>(
  request: T,
  filters: PreparedContactFilters,
  companyIds: readonly string[] = [],
): T {
  let next = request as unknown as ContactFilterRequest;
  if (!filters.includeDeleted) next = next.is("deleted_at", null);
  if (filters.onlyArchived) next = next.not("archived_at", "is", null);
  else if (!filters.includeArchived) next = next.is("archived_at", null);
  if (filters.lifecycle) next = next.eq("lifecycle", filters.lifecycle);
  if (filters.companyId) next = next.eq("company_id", filters.companyId);
  if (filters.tag) next = next.contains("tags", [filters.tag]);
  if (filters.filter === "no-tags") next = next.eq("tags", "{}");
  if (filters.createdFrom) next = next.gte("created_at", filters.createdFrom);
  if (filters.createdBefore) next = next.lt("created_at", filters.createdBefore);
  if (filters.owedIds) next = next.in("id", filters.owedIds);
  if (filters.search?.trim()) {
    next = next.or(contactSearchOrFilter(filters.search, companyIds));
  }
  return next as unknown as T;
}

const CONTACT_FALLBACK = "CRM_VALIDATION_FAILED" as const;
const CONTACT_SAVE_FAILED = "CRM_CONTACT_SAVE_FAILED" as const;

async function contactCompanySearchIds(
  supabase: SupabaseClient,
  tenantId: string,
  search: string | undefined,
): Promise<Result<string[]>> {
  const term = search?.trim();
  if (!term) return { ok: true, data: [] };
  const found = await query<Array<{ id: string }>>(
    () =>
      supabase
        .from("companies")
        .select("id")
        .eq("tenant_id", tenantId)
        .is("archived_at", null)
        .ilike("name", `%${escapeLikePattern(term)}%`)
        .limit(1000),
    CONTACT_FALLBACK,
  );
  if (!found.ok) return found;
  return { ok: true, data: found.data.map((row) => row.id) };
}

/** Searchable, filterable contact list. Never returns deleted rows by default. */
export async function listContacts(
  supabase: SupabaseClient,
  tenantId: string,
  options: ContactListOptions = {},
): Promise<Result<Contact[]>> {
  const prepared = await prepareContactFilters(supabase, tenantId, options);
  if (!prepared.ok) return prepared;
  const filters = prepared.data;
  if (filters.filter === "owed" && (filters.owedIds?.length ?? 0) === 0) {
    return { ok: true, data: [] };
  }
  const companyIds = await contactCompanySearchIds(supabase, tenantId, filters.search);
  if (!companyIds.ok) return companyIds;
  return query<Contact[]>(() => {
    let request = applyContactFilters(
      supabase
        .from("contacts")
        .select("*")
        .eq("tenant_id", tenantId)
        .order("last_activity_at", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false }),
      filters,
      companyIds.data,
    );

    if (filters.limit !== undefined) {
      const offset = filters.offset ?? 0;
      request = request.range(offset, offset + filters.limit - 1);
    }

    return request;
  }, CONTACT_FALLBACK);
}

export function listContactChoices(supabase: SupabaseClient, tenantId: string, search: string) {
  type Choice = Pick<Contact, "id" | "name" | "phone" | "email"> & {
    company: { id: string; name: string } | null;
  };
  return query<Choice[]>(() => applyContactFilters(
    supabase.from("contacts")
      .select("id,name,phone,email,company:companies(id,name)")
      .eq("tenant_id", tenantId)
      .order("name")
      .order("id")
      .limit(50)
      .returns<Choice[]>(),
    { search },
  ));
}

export async function listContactTags(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<Result<string[]>> {
  const rows = await query<Array<{ tags: string[] | null }>>(
    () =>
      supabase
        .from("contacts")
        .select("tags")
        .eq("tenant_id", tenantId)
        .is("deleted_at", null)
        .is("archived_at", null),
    CONTACT_FALLBACK,
  );
  if (!rows.ok) return rows;
  const tags = new Set<string>();
  for (const row of rows.data) for (const tag of row.tags ?? []) tags.add(tag);
  return { ok: true, data: [...tags].sort((a, b) => a.localeCompare(b)) };
}

export async function listContactNames(
  supabase: SupabaseClient,
  tenantId: string,
  ids: string[],
): Promise<Result<Array<{ id: string; name: string }>>> {
  if (ids.length === 0) return { ok: true, data: [] };
  return query<Array<{ id: string; name: string }>>(() =>
    supabase
      .from("contacts")
      .select("id, name")
      .eq("tenant_id", tenantId)
      // A person the client deleted has no page, so they must not read as living.
      .is("deleted_at", null)
      .is("archived_at", null)
      .in("id", [...new Set(ids)]),
  );
}

/** The total matching a contact list, counted by the database rather than fetched rows. */
export async function countContacts(
  supabase: SupabaseClient,
  tenantId: string,
  filters: ContactFilters = {},
): Promise<Result<number>> {
  const prepared = await prepareContactFilters(supabase, tenantId, filters);
  if (!prepared.ok) return prepared;
  const preparedFilters = prepared.data;
  if (preparedFilters.filter === "owed" && (preparedFilters.owedIds?.length ?? 0) === 0) {
    return { ok: true, data: 0 };
  }
  const companyIds = await contactCompanySearchIds(supabase, tenantId, preparedFilters.search);
  if (!companyIds.ok) return companyIds;
  return query<number>(async () => {
    const request = applyContactFilters(
      supabase
        .from("contacts")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tenantId),
      preparedFilters,
      companyIds.data,
    );
    const { count, error } = await request;
    return { data: count, error };
  }, CONTACT_FALLBACK);
}

export async function getContact(
  supabase: SupabaseClient,
  tenantId: string,
  contactId: string,
): Promise<Result<Contact | null>> {
  return query<Contact | null>(() =>
    supabase
      .from("contacts")
      .select("*")
      .eq("tenant_id", tenantId)
      .eq("id", contactId)
      .maybeSingle<Contact>(),
  );
}

/**
 * One exact match per column. A single ".or()" string built from user input
 * would have to escape PostgREST syntax, and an unescaped comma or period in a
 * phone number or email changes the filter.
 */
export async function findContactId(
  supabase: SupabaseClient,
  tenantId: string,
  column: "phone" | "email",
  value: string,
): Promise<Result<string | null>> {
  const found = await query<{ id: string } | null>(
    () =>
      supabase
        .from("contacts")
        .select("id")
        .eq("tenant_id", tenantId)
        .eq(column, value)
        .is("deleted_at", null)
        .is("archived_at", null)
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle<{ id: string }>(),
    CONTACT_FALLBACK,
  );
  if (!found.ok) return found;
  return { ok: true, data: found.data?.id ?? null };
}

export type NewLead = {
  name: string;
  phone: string;
  email?: string | null;
  source: string;
  tags?: string[];
  notes?: string | null;
};

export type LeadDuplicate = {
  id: string;
  name: string;
  lifecycle: string;
  source: string;
};

export type LeadIntake =
  | { created: true; contact: Contact; cardId: string }
  | { created: false; duplicate: LeadDuplicate };

/** The intake values from the old source list keep their meaning. */
const SOURCE_ALIASES: Record<string, string> = {
  webchat: "social",
  missed_call: "phone",
};

/**
 * The writer's refusal keeps the reason the database gave, so a screen can show
 * it in plain words instead of a generic save failure.
 */
function plainLeadReason(error: AppError): AppError {
  const thrown = typeof error.detail.thrown === "string" ? error.detail.thrown : "";
  if (thrown.includes("CRM_UNAUTHORIZED")) {
    return new AppError("CRM_UNAUTHORIZED", { detail: error.detail });
  }
  if (thrown.includes("the business has no default pipeline")) {
    return new AppError("CRM_PIPELINE_SAVE_FAILED", { detail: error.detail });
  }
  const marker = "CRM_VALIDATION_FAILED: ";
  const at = thrown.indexOf(marker);
  if (at >= 0) {
    return new AppError("CRM_VALIDATION_FAILED", {
      detail: error.detail,
      message: thrown.slice(at + marker.length).trim(),
    });
  }
  return error;
}

/**
 * The one writer for a lead. The duplicate check, the person row and the first
 * card are one database transaction, so two intakes at the same moment make one
 * person. A match is returned, never written over, so the screen can offer the
 * existing record.
 */
/**
 * One rule for "the same person", used by every save path. A phone compares as
 * its last ten digits, so "0917 123 4567", "+63 917 123 4567" and "917-123-4567"
 * are one number. An email compares without its capitals or outer spaces.
 */
export function phoneKey(value?: string | null): string | null {
  const digits = value?.replace(/\D+/g, "") ?? "";
  if (digits.length < 7) return null;
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

export function emailKey(value?: string | null): string | null {
  const flat = value?.trim().toLowerCase();
  return flat ? flat : null;
}

export type PersonMatch = {
  id: string;
  name: string;
  lifecycle: string;
  source: string;
  matchedOn: "phone" | "email";
};

/** The people of one business, keyed the way a phone number and an email read. */
export type PeopleIndex = {
  byPhone: Map<string, PersonMatch>;
  byEmail: Map<string, PersonMatch>;
};

export type PersonIndexRow = {
  id: string;
  name: string;
  lifecycle: string;
  source: string;
  phone: string | null;
  email: string | null;
};

/** Oldest first, so the first save of a person is the one a later save names. */
export function buildPeopleIndex(rows: PersonIndexRow[]): PeopleIndex {
  const byPhone = new Map<string, PersonMatch>();
  const byEmail = new Map<string, PersonMatch>();
  for (const row of rows) {
    const phone = phoneKey(row.phone);
    const email = emailKey(row.email);
    if (phone && !byPhone.has(phone)) {
      byPhone.set(phone, { id: row.id, name: row.name, lifecycle: row.lifecycle, source: row.source, matchedOn: "phone" });
    }
    if (email && !byEmail.has(email)) {
      byEmail.set(email, { id: row.id, name: row.name, lifecycle: row.lifecycle, source: row.source, matchedOn: "email" });
    }
  }
  return { byPhone, byEmail };
}

export function lookupPersonIndex(
  index: PeopleIndex,
  input: { phone?: string | null; email?: string | null; excludeId?: string },
): PersonMatch | null {
  const phone = phoneKey(input.phone);
  const email = emailKey(input.email);
  const found = (phone ? index.byPhone.get(phone) : undefined) ?? (email ? index.byEmail.get(email) : undefined);
  if (!found) return null;
  if (input.excludeId && found.id === input.excludeId) return null;
  return found;
}

/** One read of this business's people, for a check that must run many times. */
export async function readPeopleIndex(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<Result<PeopleIndex>> {
  const rows = await query<PersonIndexRow[]>(() =>
    supabase
      .from("contacts")
      .select("id, name, lifecycle, source, phone, email")
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .order("created_at", { ascending: true })
      .limit(2000),
  );
  if (!rows.ok) return rows;
  return { ok: true, data: buildPeopleIndex(rows.data) };
}

/**
 * The person in this business who already holds this phone or this email, read
 * oldest first so two Anas always answer with the first one. A row outside the
 * business is never seen.
 */
export async function findPersonMatch(
  supabase: SupabaseClient,
  tenantId: string,
  input: { phone?: string | null; email?: string | null; excludeId?: string },
): Promise<Result<PersonMatch | null>> {
  const index = await readPeopleIndex(supabase, tenantId);
  if (!index.ok) return index;
  return { ok: true, data: lookupPersonIndex(index.data, input) };
}

/** Every other person in this business who holds this phone or this email. */
export async function findSamePersonPeers(
  supabase: SupabaseClient,
  tenantId: string,
  contact: { id: string; phone?: string | null; email?: string | null },
): Promise<Result<PersonMatch[]>> {
  const phone = phoneKey(contact.phone);
  const email = emailKey(contact.email);
  if (!phone && !email) return { ok: true, data: [] };

  const rows = await query<
    Array<{ id: string; name: string; lifecycle: string; source: string; phone: string | null; email: string | null }>
  >(() =>
    supabase
      .from("contacts")
      .select("id, name, lifecycle, source, phone, email")
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .neq("id", contact.id)
      .order("created_at", { ascending: true })
      .limit(2000),
  );
  if (!rows.ok) return rows;

  const peers: PersonMatch[] = [];
  for (const row of rows.data) {
    if (phone && phoneKey(row.phone) === phone) {
      peers.push({ id: row.id, name: row.name, lifecycle: row.lifecycle, source: row.source, matchedOn: "phone" });
    } else if (email && emailKey(row.email) === email) {
      peers.push({ id: row.id, name: row.name, lifecycle: row.lifecycle, source: row.source, matchedOn: "email" });
    }
  }
  return { ok: true, data: peers };
}

export type NewPerson = {
  name: string;
  phone: string | null;
  email: string | null;
  /** Add anyway: the person asked for, even though one already matches. */
  allowDuplicate?: boolean;
};

export type PersonIntake =
  | { created: true; id: string; name: string }
  | { created: false; duplicate: { id: string; name: string; lifecycle: string; matchedOn: "phone" | "email" } };

/** A person added by hand is a contact, so they start won and on no board. */
export async function createPerson(
  supabase: SupabaseClient,
  tenantId: string,
  input: NewPerson,
): Promise<Result<PersonIntake>> {
  const phone = input.phone?.trim() || null;
  const email = input.email?.trim().toLowerCase() || null;

  if (!input.allowDuplicate) {
    const existing = await findPersonMatch(supabase, tenantId, { phone, email });
    if (!existing.ok) return existing;
    if (existing.data) {
      const { id, name, lifecycle, matchedOn } = existing.data;
      return { ok: true, data: { created: false, duplicate: { id, name, lifecycle, matchedOn } } };
    }
  }

  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("contacts")
    .insert({
      tenant_id: tenantId,
      name: input.name,
      phone,
      email,
      source: "manual",
      lifecycle: "won",
      won_at: now,
      last_activity_at: now,
    })
    .select("id, name")
    .single<{ id: string; name: string }>();

  if (!error && data) {
    await fireAutomationTrigger({
      tenantId,
      triggerType: "new_lead",
      sourceRecordId: data.id,
      contactId: data.id,
    });
    return { ok: true, data: { created: true, id: data.id, name: data.name } };
  }
  return {
    ok: false,
    error: new AppError("CRM_CONTACT_SAVE_FAILED", {
      detail: { table: "contacts", code: error?.code, message: error?.message },
    }),
  };
}

export async function createLead(
  supabase: SupabaseClient,
  tenantId: string,
  input: NewLead,
): Promise<Result<LeadIntake>> {
  // The same-person rule runs before the database writer, because that writer
  // compares the phone as written. A booking or a form then attaches to the
  // person it matched, and no second person appears.
  const matched = await findPersonMatch(supabase, tenantId, {
    phone: input.phone,
    email: input.email ?? null,
  });
  if (!matched.ok) return matched;
  if (matched.data) {
    return {
      ok: true,
      data: {
        created: false,
        duplicate: {
          id: matched.data.id,
          name: matched.data.name,
          lifecycle: matched.data.lifecycle,
          source: matched.data.source,
        },
      },
    };
  }

  const result = await query<
    Array<{
      created: boolean;
      contact_id: string | null;
      card_id: string | null;
      match_id: string | null;
      match_name: string | null;
      match_lifecycle: string | null;
      match_source: string | null;
    }>
  >(
    () =>
      supabase.rpc("create_lead", {
        p_tenant: tenantId,
        p_name: input.name,
        p_phone: input.phone,
        p_email: input.email ?? null,
        p_source: SOURCE_ALIASES[input.source] ?? input.source,
        p_notes: input.notes ?? null,
        p_tags: input.tags ?? [],
      }),
    CONTACT_SAVE_FAILED,
  );
  if (!result.ok) return { ok: false, error: plainLeadReason(result.error) };

  const row = result.data[0];
  if (!row) {
    return { ok: false, error: new AppError("CRM_CONTACT_SAVE_FAILED") };
  }

  if (!row.created) {
    return {
      ok: true,
      data: {
        created: false,
        duplicate: {
          id: row.match_id ?? "",
          name: row.match_name ?? "",
          lifecycle: row.match_lifecycle ?? "lead",
          source: row.match_source ?? "",
        },
      },
    };
  }

  const contact = await getContact(supabase, tenantId, row.contact_id ?? "");
  if (!contact.ok) return contact;
  if (!contact.data) {
    return { ok: false, error: new AppError("CRM_CONTACT_SAVE_FAILED") };
  }
  await fireAutomationTrigger({
    tenantId,
    triggerType: "new_lead",
    sourceRecordId: contact.data.id,
    contactId: contact.data.id,
  });
  return {
    ok: true,
    data: { created: true, contact: contact.data, cardId: row.card_id ?? "" },
  };
}

export type ContactPatch = Partial<
  Pick<
    Contact,
    | "name"
    | "phone"
    | "email"
    | "tags"
    | "notes"
    | "replied"
    | "booked"
    | "company_id"
    | "hourly_rate_cents"
  >
>;

export async function updateContact(
  supabase: SupabaseClient,
  tenantId: string,
  contactId: string,
  patch: ContactPatch,
): Promise<Result<Contact>> {
  return query<Contact>(
    () =>
      supabase
        .from("contacts")
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq("tenant_id", tenantId)
        .eq("id", contactId)
        .select("*")
        .single<Contact>(),
    CONTACT_SAVE_FAILED,
  );
}

export type TimelineItem = {
  id: string;
  kind: "message" | "appointment" | "workflow";
  at: string;
  title: string;
  description: string;
  failed: boolean;
};

export type ActivityCursor = Pick<TimelineItem, "at" | "id" | "kind">;

export function getContactTimeline(
  supabase: SupabaseClient,
  tenantId: string,
  contactId: string,
  enabledModuleIds: readonly string[],
  cursor?: ActivityCursor,
  newer = false,
) {
  return readActivityPage(supabase, tenantId, { contactId }, enabledModuleIds, cursor, newer);
}

export async function readActivityPage(
  supabase: SupabaseClient,
  tenantId: string,
  scope: { contactId: string } | { companyId: string },
  enabledModuleIds: readonly string[],
  cursor?: ActivityCursor,
  newer = false,
  previewSize?: number,
) {
  const enabled = new Set(enabledModuleIds);
  const workflows = new Set(MODULES.flatMap(module => module.workflows));
  const hiddenWorkflows = [...workflows].filter(workflow => {
    const owner = MODULES.find(module => module.workflows.includes(workflow));
    return owner && !enabled.has(owner.id);
  });
  const company = "companyId" in scope;
  const result = await query<(TimelineItem & { has_more: boolean })[]>(() => {
    const request = supabase.rpc(company ? "company_activity_page" : "contact_activity_page", {
      p_tenant: tenantId,
      ...(company ? { p_company: scope.companyId } : { p_contact: scope.contactId }),
      p_messages: enabled.has("instant_reply") || enabled.has("review_request"),
      p_appointments: enabled.has("appointment") || enabled.has("booking_page"),
      p_hidden_workflows: hiddenWorkflows,
      p_at: cursor?.at ?? null,
      p_id: cursor?.id ?? null,
      p_kind: cursor?.kind ?? null,
      p_newer: newer,
    });
    return previewSize ? request.limit(previewSize) : request;
  });
  if (!result.ok) return result;
  const rows = result.data;
  const more = rows[0]?.has_more ?? false;
  return { ok: true as const, data: {
    items: rows,
    previous: (newer ? more : cursor) ? rows[0] : undefined,
    next: (newer ? cursor : more) ? rows.at(-1) : undefined,
  }};
}

/**
 * Soft delete, the row stays and can be restored. The write and its audit row
 * go through one security-definer function, because client users cannot insert
 * audit rows themselves.
 */
function contactFunctionError(error: AppError): AppError {
  const thrown = typeof error.detail.thrown === "string" ? error.detail.thrown : "";
  if (thrown.includes("CRM_CONTACT_NOT_FOUND")) {
    return new AppError("CRM_CONTACT_NOT_FOUND", { detail: error.detail });
  }
  if (thrown.includes("CRM_UNAUTHORIZED")) {
    return new AppError("CRM_UNAUTHORIZED", { detail: error.detail });
  }
  return error;
}

export async function setContactDeleted(
  supabase: SupabaseClient,
  tenantId: string,
  contactId: string,
  deleted: boolean,
): Promise<Result<Contact>> {
  const result = await query<Contact>(() =>
    supabase
      .rpc("set_tenant_contact_deleted", { p_contact_id: contactId, p_deleted: deleted })
      .single<Contact>(),
    CONTACT_SAVE_FAILED,
  );
  const mapped = result.ok ? result : { ok: false as const, error: contactFunctionError(result.error) };
  return mapSqlAuditFailure(mapped, tenantId, "contacts");
}

export async function setContactArchived(
  supabase: SupabaseClient,
  tenantId: string,
  contactId: string,
  archived: boolean,
): Promise<Result<Contact>> {
  const result = await query<Contact>(() =>
    supabase
      .rpc("set_tenant_contact_archived", { p_contact_id: contactId, p_archived: archived })
      .single<Contact>(),
    CONTACT_SAVE_FAILED,
  );
  const mapped = result.ok ? result : { ok: false as const, error: contactFunctionError(result.error) };
  return mapSqlAuditFailure(mapped, tenantId, "contacts");
}
