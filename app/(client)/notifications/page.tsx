import type { Metadata } from "next";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { NotificationsInbox } from "@/components/shared/NotificationsInbox";
import { PageHeader } from "@/components/shared/PageHeader";
import { ClientPageFailure } from "@/components/shared/ClientFailure";
import { getClientSession, getEnabledModuleIds } from "@/lib/auth/session";
import { getClientNotificationFeed } from "@/lib/db/notification-feed";
import { applyNotificationStates, getNotificationStates } from "@/lib/db/notification-state";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ n?: string }>;
}) {
  const { n } = await searchParams;
  const session = await getClientSession();
  if (!session.ok) return <ClientPageFailure error={session.error} />;

  const { tenant } = session.data;
  const supabase = await getServerSupabase();
  if (!supabase) return <ClientPageFailure error={{ code: "CRM_CONFIG_MISSING" }} />;

  const enabled = await getEnabledModuleIds(tenant.id);
  const [items, states] = await Promise.all([
    getClientNotificationFeed(supabase, tenant.id, enabled, tenant.timezone, session.data.userId),
    getNotificationStates(supabase, session.data.userId),
  ]);

  return (
    <>
      <PageHeader
        title="Notifications"
        info={
          <InfoPopover
            title="Notifications"
            label="Notifications"
            body="The people, messages, bookings and team notices that are waiting for you. Each row opens its screen. Use the menu on a row to mark it read, snooze it or move it to the archive."
          />
        }
      />
      <NotificationsInbox
        items={applyNotificationStates(items, states)}
        scope="client"
        emptyDescription="New contacts, unread messages, new bookings and team notices appear here."
        initialItemId={n}
      />
    </>
  );
}
