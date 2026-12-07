"use client";

import {
  CalendarDays,
  Columns3,
  LayoutDashboard,
  LifeBuoy,
  MessageSquare,
  Settings,
  Star,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { WorkspaceShell } from "@/components/shared/WorkspaceShell";
import type { Business } from "@/lib/db/membership";
import type { NavIcon, ModuleRoute } from "@/lib/modules";
import { BusinessSwitcher } from "./BusinessSwitcher";

const ICONS: Record<NavIcon, LucideIcon> = {
  dashboard: LayoutDashboard,
  contacts: Users,
  pipeline: Columns3,
  messages: MessageSquare,
  calendar: CalendarDays,
  reviews: Star,
  settings: Settings,
};

/** The client face. The navigation is built from the tenant's enabled modules. */
export function AppShell({
  nav,
  businessName,
  businesses,
  email,
  children,
}: {
  nav: ModuleRoute[];
  businessName: string;
  businesses: Business[];
  email: string;
  children: ReactNode;
}) {
  const items = [
    ...nav.map((route) => ({
      href: route.href,
      label: route.label,
      icon: ICONS[route.icon],
    })),
    // Support is not a module, so it is always in the sidebar.
    { href: "/support", label: "Support", icon: LifeBuoy },
  ];
  const settings = items.filter((item) => item.href === "/settings");
  const main = items.filter((item) => item.href !== "/settings");

  return (
    <WorkspaceShell
      home="/dashboard"
      context={businessName}
      contextSlot={(isCollapsed) => <BusinessSwitcher businesses={businesses} isCollapsed={isCollapsed} />}
      navLabel="Main"
      sections={[
        { title: "Main", items: main },
        ...(settings.length > 0 ? [{ title: "Account", items: settings }] : []),
      ]}
      email={email}
    >
      {children}
    </WorkspaceShell>
  );
}
