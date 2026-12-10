import type { CSSProperties, ReactNode } from "react";
import { AdminShell } from "@/components/admin/AdminShell";
import { AppearanceProvider } from "@/components/shared/AppearanceProvider";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { getAdminSession } from "@/lib/auth/session";
import { EMPTY_ADMIN_NAV_BADGES, getAdminNavBadges } from "@/lib/db/admin-nav-badges";
import { getAdminNotificationFeed } from "@/lib/db/notification-feed";
import { applyNotificationStates, getNotificationStates } from "@/lib/db/notification-state";
import { bellNotifications, type AppNotification } from "@/lib/notifications";
import { getAdminTheme } from "@/lib/db/theme";
import { defaultMode, defaultTheme, themeVariables } from "@/lib/themes";
import { getServerSupabase } from "@/lib/supabase/server";

// Admin data is live metadata, never prerendered or cached.
export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const session = await getAdminSession();

  if (!session.ok) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-6">
        <ErrorBox error={session.error} showCode={session.error.code !== "CRM_UNAUTHORIZED"} />
      </main>
    );
  }

  const supabase = await getServerSupabase();
  // Loaded once here so no admin page loads its own badge count.
  const [appearance, badges, notifications] = supabase
    ? await Promise.all([
        getAdminTheme(supabase, session.data.userId),
        getAdminNavBadges(supabase),
        Promise.all([
          getAdminNotificationFeed(supabase),
          getNotificationStates(supabase, session.data.userId),
        ]).then(([feed, states]) => bellNotifications(applyNotificationStates(feed, states))),
      ])
    : [null, EMPTY_ADMIN_NAV_BADGES, [] as AppNotification[]];
  const theme = appearance?.ok ? appearance.data.theme : defaultTheme;
  const mode = appearance?.ok ? appearance.data.mode : defaultMode;

  return (
    <AppearanceProvider initialTheme={theme} initialMode={mode} canWrite scope="admin">
      <div
        data-appearance-root
        data-theme={theme}
        data-mode={mode}
        style={themeVariables(theme, mode) as CSSProperties}
        className="min-h-dvh bg-bg text-ink"
      >
        <AdminShell
          name={session.data.profile.full_name ?? undefined}
          email={session.data.email}
          badges={badges}
          notifications={notifications}
        >
          {children}
        </AdminShell>
      </div>
    </AppearanceProvider>
  );
}
