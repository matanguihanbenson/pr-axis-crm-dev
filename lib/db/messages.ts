import type { SupabaseClient } from "@supabase/supabase-js";
import type { Contact, Message } from "./types";
import { query, type Result } from "./result";

export type Thread = {
  contactId: string;
  contactName: string;
  lastBody: string;
  lastAt: string;
  status: Message["status"];
  channel: Message["channel"];
  failed: boolean;
};

type JoinedMessage = Message & { contacts: Pick<Contact, "name"> | null };

/** The single inbox, grouped by contact, newest thread first. */
export async function listThreads(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<Result<Thread[]>> {
  return query<Thread[]>(async () => {
    const { data, error } = await supabase
      .from("messages")
      .select("*, contacts(name)")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false })
      .limit(300)
      .returns<JoinedMessage[]>();

    if (error) return { data: null, error };

    const threads = new Map<string, Thread>();
    for (const message of data ?? []) {
      // A test send has no contact, so it belongs to no thread.
      if (!message.contact_id || threads.has(message.contact_id)) continue;
      threads.set(message.contact_id, {
        contactId: message.contact_id,
        contactName: message.contacts?.name ?? "Unknown contact",
        lastBody: message.body,
        lastAt: message.created_at,
        status: message.status,
        channel: message.channel,
        failed: message.status === "failed" || message.status === "bounced",
      });
    }

    return { data: [...threads.values()], error: null };
  });
}

export async function listMessagesForContact(
  supabase: SupabaseClient,
  tenantId: string,
  contactId: string,
): Promise<Result<Message[]>> {
  return query<Message[]>(() =>
    supabase
      .from("messages")
      .select("*")
      .eq("tenant_id", tenantId)
      .eq("contact_id", contactId)
      .order("created_at", { ascending: true }),
  );
}

export type FailedMessage = {
  id: string;
  channel: Message["channel"];
  body: string;
  subject: string | null;
  status: Message["status"];
  provider_error: string | null;
  created_at: string;
  contact_id: string;
  contact_name: string;
  contact_phone: string | null;
  contact_email: string | null;
};

type JoinedFailed = Message & {
  contacts: Pick<Contact, "name" | "phone" | "email"> | null;
};

/** The resend dialog's list: the last 7 days of failed or bounced sends. */
export async function listFailedMessages(
  supabase: SupabaseClient,
  tenantId: string,
  days = 7,
): Promise<Result<FailedMessage[]>> {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

  return query<FailedMessage[]>(async () => {
    const { data, error } = await supabase
      .from("messages")
      .select(
        "id, channel, body, subject, status, provider_error, created_at, contact_id, contacts(name, phone, email)",
      )
      .eq("tenant_id", tenantId)
      .in("status", ["failed", "bounced"])
      .gte("created_at", since)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(50)
      .returns<JoinedFailed[]>();

    if (error) return { data: null, error };

    const rows = (data ?? [])
      .filter((row) => row.contact_id !== null)
      .map((row) => ({
        id: row.id,
        channel: row.channel,
        body: row.body,
        subject: row.subject,
        status: row.status,
        provider_error: row.provider_error,
        created_at: row.created_at,
        contact_id: row.contact_id as string,
        contact_name: row.contacts?.name ?? "Unknown contact",
        contact_phone: row.contacts?.phone ?? null,
        contact_email: row.contacts?.email ?? null,
      }));

    return { data: rows, error: null };
  });
}

/** A resend is a new row that points back at the one that failed. */
export async function createResentMessage(
  supabase: SupabaseClient,
  tenantId: string,
  input: {
    contactId: string;
    channel: Message["channel"];
    body: string;
    subject: string | null;
    resentFrom: string;
  },
): Promise<Result<Message>> {
  return query<Message>(() =>
    supabase
      .from("messages")
      .insert({
        tenant_id: tenantId,
        contact_id: input.contactId,
        channel: input.channel,
        direction: "outbound",
        body: input.body,
        subject: input.subject,
        status: "queued",
        resent_from: input.resentFrom,
      })
      .select("*")
      .single<Message>(),
  );
}

export type LastTestMessage = {
  id: string;
  status: Message["status"];
  created_at: string;
  sent_at: string | null;
  provider_error: string | null;
};

/** The last test send for the screen. A test has no contact, so it is not an inbox thread. */
export async function getLastTestMessage(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<Result<LastTestMessage | null>> {
  return query<LastTestMessage | null>(() =>
    supabase
      .from("messages")
      .select("id, status, created_at, sent_at, provider_error")
      .eq("tenant_id", tenantId)
      .eq("is_test", true)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle<LastTestMessage>(),
  );
}

/** §4.3.3: the test send is logged with the test flag so reports ignore it. */
export async function createTestMessage(
  supabase: SupabaseClient,
  tenantId: string,
  input: { channel: Message["channel"]; body: string; subject: string | null },
): Promise<Result<Message>> {
  return query<Message>(() =>
    supabase
      .from("messages")
      .insert({
        tenant_id: tenantId,
        contact_id: null,
        channel: input.channel,
        direction: "outbound",
        body: input.body,
        subject: input.subject,
        status: "queued",
        is_test: true,
      })
      .select("*")
      .single<Message>(),
  );
}

export async function markMessageResult(
  supabase: SupabaseClient,
  messageId: string,
  result: { status: "sent" | "failed"; providerMessageId?: string | null; providerError?: string | null },
): Promise<Result<Message | null>> {
  return query<Message | null>(() =>
    supabase
      .from("messages")
      .update({
        status: result.status,
        provider_message_id: result.providerMessageId ?? null,
        provider_error: result.providerError ?? null,
        sent_at: result.status === "sent" ? new Date().toISOString() : null,
      })
      .eq("id", messageId)
      .select("*")
      .maybeSingle<Message>(),
  );
}

export async function createOutboundMessage(
  supabase: SupabaseClient,
  tenantId: string,
  input: {
    contactId: string;
    channel: Message["channel"];
    body: string;
    subject?: string | null;
  },
): Promise<Result<Message>> {
  return query<Message>(() =>
    supabase
      .from("messages")
      .insert({
        tenant_id: tenantId,
        contact_id: input.contactId,
        channel: input.channel,
        direction: "outbound",
        body: input.body,
        subject: input.subject ?? null,
        status: "queued",
      })
      .select("*")
      .single<Message>(),
  );
}
