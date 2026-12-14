import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/PageHeader";
import { ClientPageFailure } from "@/components/shared/ClientFailure";
import { AddPlatformDialog } from "@/components/client/messages/AddPlatformDialog";
import { ConversationSide } from "@/components/client/messages/ConversationSide";
import { ConversationView } from "@/components/client/messages/ConversationView";
import { ConversationsList } from "@/components/client/messages/ConversationsList";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession } from "@/lib/auth/session";
import { getConversation, getConversations, type ConversationFilter } from "@/lib/db/conversations";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Messages" };

const FILTERS: ConversationFilter[] = ["all", "unread", "reply"];

export default async function MessagesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await getClientSession();
  if (!session.ok) return <ClientPageFailure error={session.error} />;

  const { tenant } = session.data;
  await requireFeatureEnabled(tenant.id, "instant_reply", "messages");

  const supabase = await getServerSupabase();
  if (!supabase) return <ClientPageFailure error={{ code: "CRM_CONFIG_MISSING" }} />;

  const params = await searchParams;
  const filter = FILTERS.find((value) => value === params.view) ?? "all";
  const search = typeof params.q === "string" ? params.q.slice(0, 160) : "";
  const chosen = typeof params.c === "string" ? params.c.slice(0, 64) : "";
  const timeZone = tenant.timezone ?? "Asia/Manila";

  const conversations = await getConversations(supabase, tenant.id, filter, search);
  if (!conversations.ok) {
    return <ClientPageFailure error={conversations.error} tenantId={tenant.id} module="instant_reply" />;
  }
  const rows = conversations.data;
  const activeKey = rows.some((row) => row.key === chosen) ? chosen : (rows[0]?.key ?? "");
  const thread = activeKey
    ? await getConversation(supabase, tenant.id, activeKey, timeZone)
    : null;
  if (thread && !thread.ok) {
    return <ClientPageFailure error={thread.error} tenantId={tenant.id} module="instant_reply" />;
  }

  const nothingAtAll = rows.length === 0 && !search && filter === "all";
  const listEmpty = search
    ? "No conversation matches that search."
    : filter === "unread"
      ? "No unread message is waiting."
      : filter === "reply"
        ? "No conversation needs a reply."
        : "No conversation has started yet.";

  return (
    <>
      <PageHeader
        title="Messages"
        description="Every conversation with the people who write to you."
        actions={<AddPlatformDialog />}
      />

      {nothingAtAll ? (
        <p className="text-sm text-muted">
          No message has arrived yet. A text or an email from a customer appears here.
        </p>
      ) : (
        <div
          aria-label="Message center"
          className="grid gap-4 lg:grid-cols-[22rem_minmax(0,1fr)] xl:grid-cols-[22rem_minmax(0,1fr)_18rem]"
        >
          <ConversationsList
            rows={rows}
            filter={filter}
            search={search}
            activeKey={activeKey || null}
            emptySearch={listEmpty}
          />

          <div className="min-w-0 space-y-4">
            {thread && thread.data ? (
              <ConversationView
                thread={thread.data}
                timeZone={timeZone}
                contactHref={thread.data.contact ? `/contacts/${thread.data.contact.id}` : undefined}
              />
            ) : (
              <p className="text-sm text-muted">Choose a conversation to read it.</p>
            )}
          </div>

          {thread && thread.data?.side ? (
            <div className="min-w-0 xl:col-start-3">
              <ConversationSide side={thread.data.side} />
            </div>
          ) : null}
        </div>
      )}
    </>
  );
}
