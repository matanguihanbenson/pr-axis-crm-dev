import type { SupabaseClient } from "@supabase/supabase-js";
import type { TicketCategory, TicketPriority, TicketStatus } from "@/lib/tickets";
import { query, type Result } from "./result";

export type TicketAttachment = {
  path: string;
  name: string;
  size: number;
  type: string;
};

export type SupportTicket = {
  id: string;
  ticket_number: number;
  tenant_id: string;
  created_by: string;
  title: string;
  description: string;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketStatus;
  resolved_at: string | null;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
};

export type TicketMessage = {
  id: string;
  ticket_id: string;
  author_id: string | null;
  author_role: "client" | "admin" | "system";
  body: string;
  attachments: TicketAttachment[];
  is_internal: boolean;
  created_at: string;
};

export type SupportTicketWithMessages = {
  ticket: SupportTicket;
  messages: TicketMessage[];
};

const TICKET_COLUMNS =
  "id, ticket_number, tenant_id, created_by, title, description, category, priority, status, resolved_at, closed_at, created_at, updated_at";

const MESSAGE_COLUMNS =
  "id, ticket_id, author_id, author_role, body, attachments, is_internal, created_at";

/** The tenant filter is written here as well as in RLS, so a wrong id cannot leak. */
export async function listTenantTickets(
  supabase: SupabaseClient,
  tenantId: string,
  filters: { status?: TicketStatus; search?: string } = {},
): Promise<Result<SupportTicket[]>> {
  const search = filters.search?.trim();

  return query<SupportTicket[]>(() => {
    let builder = supabase
      .from("support_tickets")
      .select(TICKET_COLUMNS)
      .eq("tenant_id", tenantId)
      .order("updated_at", { ascending: false });

    if (filters.status) builder = builder.eq("status", filters.status);
    if (search) {
      const number = Number.parseInt(search.replace(/\D/g, ""), 10);
      builder =
        Number.isFinite(number) && number > 0
          ? builder.or(`title.ilike.%${search}%,ticket_number.eq.${number}`)
          : builder.ilike("title", `%${search}%`);
    }

    return builder.returns<SupportTicket[]>();
  }, "CRM_TICKET_NOT_FOUND");
}

/**
 * The ticket and its thread in one call. RLS hides internal notes from a
 * client, and the tenant filter keeps another tenant's ticket out even if an
 * id is guessed.
 */
export async function getTenantTicket(
  supabase: SupabaseClient,
  tenantId: string,
  ticketId: string,
): Promise<Result<SupportTicketWithMessages | null>> {
  const ticket = await query<SupportTicket | null>(
    () =>
      supabase
        .from("support_tickets")
        .select(TICKET_COLUMNS)
        .eq("id", ticketId)
        .eq("tenant_id", tenantId)
        .maybeSingle<SupportTicket>(),
    "CRM_TICKET_NOT_FOUND",
  );

  if (!ticket.ok) return ticket;
  if (!ticket.data) return { ok: true, data: null };

  const messages = await query<TicketMessage[]>(
    () =>
      supabase
        .from("support_ticket_messages")
        .select(MESSAGE_COLUMNS)
        .eq("ticket_id", ticketId)
        .order("created_at", { ascending: true })
        .returns<TicketMessage[]>(),
    "CRM_TICKET_NOT_FOUND",
  );

  if (!messages.ok) return messages;

  return { ok: true, data: { ticket: ticket.data, messages: messages.data } };
}

export async function createTenantTicket(
  supabase: SupabaseClient,
  input: {
    tenantId: string;
    createdBy: string;
    title: string;
    description: string;
    category: TicketCategory;
    priority: TicketPriority;
  },
): Promise<Result<SupportTicket>> {
  return query<SupportTicket>(
    () =>
      supabase
        .from("support_tickets")
        .insert({
          tenant_id: input.tenantId,
          created_by: input.createdBy,
          title: input.title.trim(),
          description: input.description.trim(),
          category: input.category,
          priority: input.priority,
          status: "Open",
        })
        .select(TICKET_COLUMNS)
        .single<SupportTicket>(),
    "CRM_TICKET_NOT_FOUND",
  );
}

export async function addTicketMessage(
  supabase: SupabaseClient,
  input: {
    ticketId: string;
    authorId: string;
    authorRole: "client" | "admin";
    body: string;
    attachments?: TicketAttachment[];
    isInternal?: boolean;
  },
): Promise<Result<TicketMessage>> {
  return query<TicketMessage>(
    () =>
      supabase
        .from("support_ticket_messages")
        .insert({
          ticket_id: input.ticketId,
          author_id: input.authorId,
          author_role: input.authorRole,
          body: input.body.trim(),
          attachments: input.attachments ?? [],
          is_internal: input.isInternal ?? false,
        })
        .select(MESSAGE_COLUMNS)
        .single<TicketMessage>(),
    "CRM_TICKET_NOT_FOUND",
  );
}

/**
 * History entries have no author and are written only by the server, so this
 * runs on the service role rather than through the client's policies.
 */
export async function addTicketSystemEntry(
  admin: SupabaseClient,
  ticketId: string,
  body: string,
): Promise<Result<TicketMessage>> {
  return query<TicketMessage>(
    () =>
      admin
        .from("support_ticket_messages")
        .insert({
          ticket_id: ticketId,
          author_role: "system",
          author_id: null,
          body,
          attachments: [],
          is_internal: false,
        })
        .select(MESSAGE_COLUMNS)
        .single<TicketMessage>(),
    "CRM_TICKET_NOT_FOUND",
  );
}

/** A client may move a ticket to Open, Resolved or Closed only (RLS enforces the same set). */
export async function setTenantTicketStatus(
  supabase: SupabaseClient,
  tenantId: string,
  ticketId: string,
  status: "Open" | "Resolved" | "Closed",
): Promise<Result<SupportTicket | null>> {
  return query<SupportTicket | null>(
    () =>
      supabase
        .from("support_tickets")
        .update({
          status,
          resolved_at: status === "Resolved" ? new Date().toISOString() : null,
          closed_at: status === "Closed" ? new Date().toISOString() : null,
        })
        .eq("id", ticketId)
        .eq("tenant_id", tenantId)
        .select(TICKET_COLUMNS)
        .maybeSingle<SupportTicket>(),
    "CRM_TICKET_NOT_FOUND",
  );
}
