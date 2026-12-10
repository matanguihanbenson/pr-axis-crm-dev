import type { Metadata } from "next";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { NotificationsInbox } from "@/components/shared/NotificationsInbox";
import { PageHeader } from "@/components/shared/PageHeader";
import { getAdminSession } from "@/lib/auth/session";
import { getAdminNotificationFeed } from "@/lib/db/notification-feed";
import { applyNotificationStates, getNotificationStates } from "@/lib/db/notification-state";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Notifications" };

export default async function AdminNotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ n?: string }>;
}) {
  const { n } = await searchParams;
  const session = await getAdminSession();
  if (!session.ok) return <ErrorBox error={session.error} showCode />;

  const supabase = await getServerSupabase();
  if (!supabase) return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} showCode />;

  const [items, states] = await Promise.all([
    getAdminNotificationFeed(supabase),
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
            body="The clients and system issues that need an admin. Each row opens its screen. Use the menu on a row to mark it read, snooze it or move it to the archive."
          />
        }
      />
      <NotificationsInbox
        items={applyNotificationStates(items, states)}
        scope="admin"
        emptyDescription="Clients waiting for review and open system issues appear here."
        initialItemId={n}
      />
    </>
  );
}
