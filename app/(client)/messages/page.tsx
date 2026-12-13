import type { Metadata } from "next";
import { ClientPageFailure } from "@/components/shared/ClientFailure";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession } from "@/lib/auth/session";
import { inboxCounts, inboxPage, platformSchema } from "@/lib/db/inbox";
import { MessagesWorkspace } from "@/components/client/MessagesWorkspace";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Messages" };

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
  if (!supabase) {
    return <ClientPageFailure error={{ code: "CRM_CONFIG_MISSING" }} />;
  }

  const params = await searchParams;
  const platform = platformSchema.safeParse(params.platform).data ?? "team";
  const unread = params.view === "unread";
  const search = typeof params.q === "string" ? params.q.slice(0, 160) : "";
  const page = Math.max(
    0,
    Math.min(100000, Number.parseInt(params.page ?? "0", 10) || 0),
  );
  const [messages, counts] = await Promise.all([
    inboxPage(supabase, tenant.id, platform, unread, search, page),
    inboxCounts(supabase, tenant.id),
  ]);
  if (!messages.ok)
    return <ClientPageFailure error={messages.error} tenantId={tenant.id} module="instant_reply" />;
  for (const result of counts)
    if (!result.ok)
      return <ClientPageFailure error={result.error} tenantId={tenant.id} module="instant_reply" />;
  return (
    <>
      <PageHeader
        title="Messages"
        description="Team messages, texts, and email in one place."
      />
      <MessagesWorkspace
      platform={platform}
      unread={unread}
      search={search}
      page={page}
      counts={counts.map((result) => (result.ok ? result.data : 0))}
        {...messages.data}
      />
    </>
  );
}
