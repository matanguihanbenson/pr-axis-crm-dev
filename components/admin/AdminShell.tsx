"use client";

import { Icon } from "@astryxdesign/core/Icon";
import {
  Building2,
  ChartColumn,
  CircleHelp,
  KeyRound,
  LayoutDashboard,
  Mail,
  Settings2,
  ShieldCheck,
  User,
} from "lucide-react";
import type { ReactNode } from "react";
import { WorkspaceShell, type ShellNavItem } from "@/components/shared/WorkspaceShell";
import type { AdminNavBadges } from "@/lib/db/admin-nav-badges";
import { ADMIN_NOTIFICATIONS_HREF, type AppNotification } from "@/lib/notifications";

// One array. Adding a screen means adding one object here.
// Workflows joins this list when its page lands (build spec §6).
const LINKS: ShellNavItem[] = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/admin/clients", label: "Clients", icon: Building2 },
  { href: "/admin/reports", label: "Reports", icon: ChartColumn },
  { href: "/admin/replies", label: "Replies", icon: Mail },
  { href: "/admin/system", label: "System", icon: Settings2 },
  // Staff help only. A client never loads this shell, and the link never leaves the admin app.
  { href: "/admin/help", label: "Help", icon: CircleHelp },
];

const ACCOUNT_MENU = [
  { id: "profile", label: "Profile", href: "/admin/profile", icon: <Icon icon={User} size="sm" /> },
  {
    id: "change-password",
    label: "Change password",
    href: "/admin/account/password",
    icon: <Icon icon={KeyRound} size="sm" />,
  },
  {
    id: "two-factor",
    label: "Two-factor authentication",
    href: "/admin/account/two-factor",
    icon: <Icon icon={ShieldCheck} size="sm" />,
  },
] satisfies Array<{ id: string; label: string; href: string; icon: ReactNode }>;

export function AdminShell({
  name,
  email,
  badges,
  notifications,
  children,
}: {
  name?: string;
  email: string;
  badges: AdminNavBadges;
  notifications: AppNotification[];
  children: ReactNode;
}) {
  const counts: Record<string, number> = {
    "/admin/clients": badges.clients,
    "/admin/system": badges.system,
  };

  return (
    <WorkspaceShell
      home="/admin"
      context="Admin"
      navLabel="Admin"
      sections={[
        {
          title: "Admin",
          items: LINKS.map((link) => ({ ...link, badge: counts[link.href] ?? 0 })),
          isHeaderHidden: true,
        },
      ]}
      email={email}
      name={name}
      accountMenu={ACCOUNT_MENU}
      settingsHref="/admin/system?tab=settings"
      notifications={notifications}
      notificationsHref={ADMIN_NOTIFICATIONS_HREF}
    >
      {children}
    </WorkspaceShell>
  );
}
