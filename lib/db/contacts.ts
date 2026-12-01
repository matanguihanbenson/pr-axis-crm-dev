import type { SupabaseClient } from "@supabase/supabase-js";
import { MODULES } from "@/lib/modules";
import type { Contact, LeadSource } from "./types";
import { listAppointmentsForContact, listWorkflowRunsForContact } from "./appointments";
import { listMessagesForContact } from "./messages";
import { mapSqlAuditFailure } from "./audit";
import { requireStage } from "./pipeline";
import { query, type Result } from "./result";

export type ContactFilters = {
  search?: string;
  stage?: string;
  source?: LeadSource;
  tag?: string;
  includeDeleted?: boolean;
};

export type ContactListOptions = ContactFilters & {
  limit?: number;
  offset?: number;
};

type ContactFilterRequest = {
  is(column: string, value: null): ContactFilterRequest;
  eq(column: string, value: string): ContactFilterRequest;
  contains(column: string, value: string[]): ContactFilterRequest;
  or(filter: string): ContactFilterRequest;
};

function applyContactFilters<T>(request: T, filters: ContactFilters): T {
  let next = request as unknown as ContactFilterRequest;
  if (!filters.includeDeleted) next = next.is("deleted_at", null);
  if (filters.stage) next = next.eq("stage", filters.stage);
  if (filters.source) next = next.eq("source", filters.source);
  if (filters.tag) next = next.contains("tags", [filters.tag]);
  if (filters.search?.trim()) {
    const term = escapeLike(filters.search.trim());
    next = next.or(`name.ilike.%${term}%,phone.ilike.%${term}%,email.ilike.%${term}%`);
  }
  return next as unknown as T;
}

const CONTACT_FALLBACK = "CRM_VALIDATION_FAILED" as const;
const CONTACT_SAVE_FAILED = "CRM_CONTACT_SAVE_FAILED" as const;

function escapeLike(value: string): string {
  return value.replace(/[%_,]/g, (match) => `\\${match}`);
}

/** Searchable, filterable contact list. Never returns deleted rows by default. */
export async function listContacts(
  supabase: SupabaseClient,
  tenantId: string,
  options: ContactListOptions = {},
): Promise<Result<Contact[]>> {
  return query<Contact[]>(() => {
    let request = applyContactFilters(
      supabase
        .from("contacts")
        .select("*")
        .eq("tenant_id", tenantId)
        .order("last_activity_at", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false }),
      options,
    );

    if (options.limit !== undefined) {
      const offset = options.offset ?? 0;
      request = request.range(offset, offset + options.limit - 1);
    }

    return request;
  }, CONTACT_FALLBACK);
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
      .in("id", [...new Set(ids)]),
  );
}

/** The total matching a contact list, counted by the database rather than fetched rows. */
export async function countContacts(
  supabase: SupabaseClient,
  tenantId: string,
  filters: ContactFilters = {},
): Promise<Result<number>> {
  return query<number>(async () => {
    const request = applyContactFilters(
      supabase
        .from("contacts")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tenantId),
      filters,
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
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle<{ id: string }>(),
    CONTACT_FALLBACK,
  );
  if (!found.ok) return found;
  return { ok: true, data: found.data?.id ?? null };
}

export type NewContact = {
  name: string;
  phone: string;
  email?: string | null;
  source: LeadSource;
  stage: string;
  tags?: string[];
  notes?: string | null;
};

export async function createContact(
  supabase: SupabaseClient,
  tenantId: string,
  input: NewContact,
): Promise<Result<Contact>> {
  return query<Contact>(() =>
    supabase
      .from("contacts")
      .insert({
        tenant_id: tenantId,
        name: input.name,
        phone: input.phone,
        email: input.email ?? null,
        source: input.source,
        stage: input.stage,
        tags: input.tags ?? [],
        notes: input.notes ?? null,
        last_activity_at: new Date().toISOString(),
      })
      .select("*")
      .single<Contact>(),
    CONTACT_SAVE_FAILED,
  );
}

export type ContactPatch = Partial<
  Pick<
    Contact,
    "name" | "phone" | "email" | "source" | "stage" | "tags" | "notes" | "replied" | "booked"
  >
>;

export async function updateContact(
  supabase: SupabaseClient,
  tenantId: string,
  contactId: string,
  patch: ContactPatch,
): Promise<Result<Contact>> {
  if (patch.stage !== undefined) {
    const valid = await requireStage(supabase, tenantId, patch.stage);
    if (!valid.ok) return valid;
  }

  return query<Contact>(() =>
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

/**
 * The contact's full history in time order: every message, booking and workflow
 * run. This is the only place those three are merged, so the detail screen and
 * any future export agree.
 */
export async function getContactTimeline(
  supabase: SupabaseClient,
  tenantId: string,
  contactId: string,
  enabledModuleIds: readonly string[],
): Promise<Result<TimelineItem[]>> {
  const enabled = new Set(enabledModuleIds);
  // A message can come from an instant reply or a review request, and an
  // appointment from the calendar or the public booking page, so either owner
  // keeps the entry visible.
  const messagesOn = enabled.has("instant_reply") || enabled.has("review_request");
  const appointmentsOn = enabled.has("appointment") || enabled.has("booking_page");

  const [messages, appointments, runs] = await Promise.all([
    messagesOn ? listMessagesForContact(supabase, tenantId, contactId) : Promise.resolve(null),
    appointmentsOn
      ? listAppointmentsForContact(supabase, tenantId, contactId)
      : Promise.resolve(null),
    listWorkflowRunsForContact(supabase, tenantId, contactId),
  ]);

  if (messages && !messages.ok) return messages;
  if (appointments && !appointments.ok) return appointments;
  if (!runs.ok) return runs;

  const items: TimelineItem[] = [
    ...(messages?.data ?? []).map((message) => ({
      id: `message-${message.id}`,
      kind: "message" as const,
      at: message.sent_at ?? message.created_at,
      title: `${message.direction === "inbound" ? "Reply" : "Sent"} by ${message.channel === "sms" ? "text" : "email"}`,
      description: message.body,
      failed: message.status === "failed" || message.status === "bounced",
    })),
    ...(appointments?.data ?? []).map((appointment) => ({
      id: `appointment-${appointment.id}`,
      kind: "appointment" as const,
      at: appointment.starts_at ?? `${appointment.booking_date}T12:00:00Z`,
      title: `Booking ${appointment.status.replace("_", " ")}`,
      description: appointment.title,
      failed: appointment.status === "no_show" || appointment.status === "cancelled",
    })),
    ...runs.data.filter((run) => {
      const owner = MODULES.find((module) => module.workflows.includes(run.workflow));
      return !owner || enabled.has(owner.id);
    }).map((run) => ({
      id: `run-${run.id}`,
      kind: "workflow" as const,
      at: run.created_at,
      title: `Automation ${run.workflow}, ${run.status}`,
      description: run.event,
      failed: run.status === "failed",
    })),
  ];

  items.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
  return { ok: true, data: items };
}

/**
 * Soft delete, the row stays and can be restored. The write and its audit row
 * go through one security-definer function, because client users cannot insert
 * audit rows themselves.
 */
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
  return mapSqlAuditFailure(result, tenantId, "contacts");
}
