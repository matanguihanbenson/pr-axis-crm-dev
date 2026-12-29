"use client";

import {
  AlarmClock,
  Building2,
  CalendarDays,
  ChartColumn,
  Clock,
  FileText,
  FolderKanban,
  History,
  Columns3,
  LayoutDashboard,
  ListChecks,
  MapPin,
  MessageSquare,
  ReceiptText,
  Settings,
  Star,
  Store,
  UserPlus,
  Users,
  Wallet,
  Workflow,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { WorkspaceShell, type ShellBrand, type ShellPlan } from "@/components/shared/WorkspaceShell";
import type { ClientNavBadges } from "@/lib/db/nav-badges";
import type { Business } from "@/lib/db/membership";
import type { NavIcon, ModuleRoute } from "@/lib/modules";
import { CLIENT_NOTIFICATIONS_HREF, type AppNotification } from "@/lib/notifications";
import { planCompactLabel } from "@/lib/plans";
import { BusinessSwitcher } from "./BusinessSwitcher";
import { GlobalSearchProvider } from "./GlobalSearch";

const ICONS: Record<NavIcon, LucideIcon> = {
  dashboard: LayoutDashboard,
  activity: History,
  reports: ChartColumn,
  leads: UserPlus,
  contacts: Users,
  companies: Building2,
  pipeline: Columns3,
  tasks: ListChecks,
  followups: AlarmClock,
  services: Wrench,
  quotes: FileText,
  invoices: ReceiptText,
  payments: Wallet,
  projects: FolderKanban,
  messages: MessageSquare,
  calendar: CalendarDays,
  visits: MapPin,
  booking: Clock,
  reviews: Star,
  workflow: Workflow,
  store: Store,
  settings: Settings,
};

/** The client face. The navigation is built from the tenant's enabled modules. */
export function AppShell({
  nav,
  businessName,
  businesses,
  email,
  name,
  plan,
  brandLogoUrl,
  badges,
  notifications,
  canAddBusiness = false,
  availableSlots = 0,
  slotsUnreadable = false,
  canWrite = false,
  canWriteContacts = false,
  showMoney = true,
  children,
}: {
  nav: ModuleRoute[];
  businessName: string;
  businesses: Business[];
  email: string;
  name?: string;
  plan?: ShellPlan | null;
  brandLogoUrl?: string | null;
  badges: ClientNavBadges;
  notifications: AppNotification[];
  canAddBusiness?: boolean;
  availableSlots?: number;
  slotsUnreadable?: boolean;
  canWrite?: boolean;
  canWriteContacts?: boolean;
  showMoney?: boolean;
  children: ReactNode;
}) {
  const brand: ShellBrand = {
    name: businessName,
    detail: planCompactLabel(plan),
    logoUrl: brandLogoUrl ?? null,
  };
  const counts: Record<string, number> = {
    "/contacts": badges.contacts,
    "/messages": badges.messages,
    "/booking": badges.booking,
  };

  // Support and Settings are not modules. They live in the account panel at the
  // bottom of the rail, so they stay out of the link list.
  const items = nav
    .filter(
      (route) =>
        route.href !== "/settings" &&
        route.href !== "/support" &&
        (!route.ownerOnly || canWrite),
    )
    .map((route) => ({
      href: route.href,
      label: route.label,
      icon: ICONS[route.icon],
      badge: counts[route.href] ?? 0,
    }));

  return (
    <GlobalSearchProvider
      routes={nav}
      canWrite={canWrite}
      canWriteContacts={canWriteContacts}
      showMoney={showMoney}
    >
      <WorkspaceShell
        home="/dashboard"
        context={businessName}
        contextSlot={(isCollapsed) => (
          <BusinessSwitcher
            businesses={businesses}
            availableSlots={availableSlots}
            slotsUnreadable={slotsUnreadable}
            isCollapsed={isCollapsed}
            canAddBusiness={canAddBusiness}
          />
        )}
        navLabel="Main"
        sections={[{ title: "Main", items }]}
        email={email}
        name={name}
        brand={brand}
        plan={plan}
        settingsHref="/settings"
        helpHref="/support/guides"
        supportHref="/support"
        notifications={notifications}
        notificationsHref={CLIENT_NOTIFICATIONS_HREF}
      >
        {children}
      </WorkspaceShell>
    </GlobalSearchProvider>
  );
}
