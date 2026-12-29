import type { ReactNode } from "react";
import { ClientAppFrame } from "@/components/client/ClientAppFrame";
import { PendingReview } from "@/components/client/PendingReview";
import { ClientPageFailure } from "@/components/shared/ClientFailure";
import { can } from "@/lib/auth/roles";
import {
  getClientSession,
  getEnabledFeatureKeys,
  getEnabledModuleIds,
} from "@/lib/auth/session";
import { readBusinessAddState } from "@/lib/db/businesses";
import { readBusinessLogos } from "@/lib/db/membership";
import { EMPTY_CLIENT_NAV_BADGES, getClientNavBadges } from "@/lib/db/nav-badges";
import { getClientNotificationFeed } from "@/lib/db/notification-feed";
import { applyNotificationStates, getNotificationStates } from "@/lib/db/notification-state";
import { bellNotifications, type AppNotification } from "@/lib/notifications";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";

// Tenant pages are per-request, always. Nothing in the client app may be
// prerendered or cached across visitors (spec 3.6, tenant isolation).
export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function ClientLayout({ children }: { children: ReactNode }) {
  const session = await getClientSession();

  if (!session.ok) {
    // Without a session nothing in the app can render, so this is the one
    // case where the shell goes too.
    return (
      <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-6">
        <ClientPageFailure error={session.error} module="session" />
      </main>
    );
  }

  const { tenant, role, businesses } = session.data;

  if (tenant.status === "onboarding" || tenant.status === "ready_for_review") {
    return <PendingReview businessName={tenant.business_name} />;
  }

  const supabase = await getServerSupabase();
  const admin = getAdminSupabase();  // The one shared context answer already carries each business logo, so the
  // separate tenants read runs only when that answer did not come back.
  const logosKnown =
    businesses.length > 0 && businesses.every((business) => business.logoUrl !== undefined);
  const [enabled, enabledFeatures, addState, logos] = await Promise.all([
    getEnabledModuleIds(tenant.id),
    getEnabledFeatureKeys(tenant.id),
    supabase && role === "client_admin" ? readBusinessAddState(supabase) : Promise.resolve(null),
    admin && businesses.length > 0 && !logosKnown
      ? readBusinessLogos(
          admin,
          businesses.map((business) => business.tenantId),
        )
      : Promise.resolve(null),
  ]);
  const businessList = logos?.ok
    ? businesses.map((business) => ({
        ...business,
        logoUrl: logos.data[business.tenantId] ?? null,
      }))
    : businesses;
  const isOwner = role === "client_admin";
  const availableSlots = isOwner && addState?.ok ? addState.data.available : 0;
  const slotsUnreadable = isOwner && !addState?.ok;

  // Loaded once here so no page loads its own badge count. Markers are written
  // by the pages, so a badge clears on the next navigation, not this one.
  // The bell lists the real unread inbox rows, so its number matches the
  // notifications screen and drops when a row is read.
  let badges = EMPTY_CLIENT_NAV_BADGES;
  let notifications: AppNotification[] = [];
  if (supabase) {
    const [navBadges, feed, states] = await Promise.all([
      getClientNavBadges(supabase, tenant.id, enabled),
      getClientNotificationFeed(supabase, tenant.id, enabled, tenant.timezone, session.data.userId),
      getNotificationStates(supabase, session.data.userId),
    ]);
    badges = navBadges;
    notifications = bellNotifications(applyNotificationStates(feed, states));
  }

  return (
    <ClientAppFrame
      tenant={tenant}
      businesses={businessList}
      email={session.data.email}
      name={session.data.profile.full_name ?? undefined}
      enabledModuleIds={enabled}
      enabledFeatureKeys={enabledFeatures}
      badges={badges}
      notifications={notifications}
      canWrite={can(role, "settings.write")}
      canWriteContacts={can(role, "contacts.write")}
      showMoney={isOwner}
      canAddBusiness={isOwner}
      availableSlots={availableSlots}
      slotsUnreadable={slotsUnreadable}
    >
      {children}
    </ClientAppFrame>
  );
}
