import type { Metadata } from "next";
import { Inbox, Mail, MessageCircle, UsersRound } from "lucide-react";
import { TeamCompose } from "@/components/client/messages/TeamCompose";
import { EmptyState } from "@/components/shared/EmptyState";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { can } from "@/lib/auth/roles";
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
  const canSend = can(session.data.role, "messages.send");
  const wantsTeam = chosen === "team" && !search && filter === "all" && canSend;
  const activeKey = wantsTeam ? "team" : rows.some((row) => row.key === chosen) ? chosen : (rows[0]?.key ?? "");
  const thread = activeKey
    ? await getConversation(supabase, tenant.id, activeKey, timeZone)
    : null;
  if (thread && !thread.ok) {
    return <ClientPageFailure error={thread.error} tenantId={tenant.id} module="instant_reply" />;
  }

  const startTeam = !search && filter === "all" && (!rows.length || wantsTeam);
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
        description="Customer conversations and messages for your team."
        actions={
          <>
            {canSend && rows.length > 0 && activeKey !== "team" && (
              <Button size="sm" href="/messages?c=team" icon={<UsersRound aria-hidden />}>Team messages</Button>
            )}
            <AddPlatformDialog />
          </>
        }
      />
      <section
        aria-label="Message center"
        className={`grid min-w-0 items-start gap-4 lg:grid-cols-[20rem_minmax(0,1fr)] ${thread?.data?.side ? "xl:grid-cols-[20rem_minmax(0,1fr)_18rem]" : ""}`}
      >
        <ConversationsList
          rows={rows}
          filter={filter}
          search={search}
          activeKey={activeKey || null}
        />
        {thread?.data ? (
          <ConversationView
            thread={thread.data}
            timeZone={timeZone}
            canSend={canSend}
            contactHref={thread.data.contact ? `/contacts/${thread.data.contact.id}` : undefined}
          />
        ) : startTeam ? (
          <Card>
            <CardHeader
              title="Team messages"
              icon={<UsersRound className="size-4" aria-hidden />}
              description="A shared conversation for the people in your workspace."
            />
            <CardBody className="border-t border-hairline">
              <section className="flex flex-col items-center gap-3 rounded-control bg-raised px-4 py-6 text-center">
                <p className="flex items-center gap-3 text-muted" aria-hidden>
                  <Mail className="size-5" />
                  <MessageCircle className="size-11 rounded-full border border-hairline bg-surface p-2 text-accent" />
                  <Inbox className="size-5" />
                </p>
                <h3 className="text-sm font-semibold text-ink">Start a team conversation</h3>
                <p className="max-w-prose text-xs text-muted">
                  Team messages stay inside this workspace. You can use them before connecting a customer inbox.
                </p>
              </section>
              {canSend && <TeamCompose />}
            </CardBody>
          </Card>
        ) : (
          <Card>
            <EmptyState
              headingLevel={2}
              icon={Inbox}
              title={search ? "No matches" : "You’re all caught up"}
              description={listEmpty}
              action={<Button size="sm" href="/messages">All conversations</Button>}
            />
          </Card>
        )}
        {thread?.data?.side && <ConversationSide side={thread.data.side} />}
      </section>
    </>
  );
}
