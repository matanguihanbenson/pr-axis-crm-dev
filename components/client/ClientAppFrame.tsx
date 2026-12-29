import type { CSSProperties, ReactNode } from "react";
import { AppShell } from "@/components/client/AppShell";
import { AppearanceProvider } from "@/components/shared/AppearanceProvider";
import { buildNav } from "@/lib/modules";
import { planPanelLabel } from "@/lib/plans";
import { defaultMode, defaultTheme, themeVariables } from "@/lib/themes";
import type { Business } from "@/lib/db/membership";
import type { ClientNavBadges } from "@/lib/db/nav-badges";
import type { Tenant } from "@/lib/db/types";
import type { AppNotification } from "@/lib/notifications";

/** The client app's branded frame, with the navigation built from the tenant's modules. */
export function ClientAppFrame({
  tenant,
  businesses,
  email,
  name,
  enabledModuleIds,
  enabledFeatureKeys,
  badges,
  notifications,
  canWrite,
  canWriteContacts = false,
  showMoney = true,
  canAddBusiness = false,
  availableSlots = 0,
  slotsUnreadable = false,
  children,
}: {
  tenant: Tenant;
  businesses: Business[];
  email: string;
  name?: string;
  enabledModuleIds: readonly string[];
  enabledFeatureKeys?: readonly string[];
  badges: ClientNavBadges;
  notifications: AppNotification[];
  canWrite: boolean;
  canWriteContacts?: boolean;
  showMoney?: boolean;
  canAddBusiness?: boolean;
  availableSlots?: number;
  slotsUnreadable?: boolean;
  children: ReactNode;
}) {
  // A database that has not run the theme migration yet still renders, in the
  // documented default, instead of an empty attribute.
  const theme = tenant.theme ?? defaultTheme;
  const mode = tenant.mode ?? defaultMode;
  const planLabel = planPanelLabel(
    tenant.plan,
    tenant.scheduled_plan,
    tenant.scheduled_plan_at,
    tenant.timezone ?? "Asia/Manila",
  );
  const plan = planLabel
    ? { ...planLabel, href: canWrite ? "/settings/plan" : undefined }
    : null;

  return (
    <AppearanceProvider
      // A business switch is a new tenant, so the provider must reseed from
      // that tenant's saved appearance instead of keeping the old state.
      key={tenant.id}
      initialTheme={theme}
      initialMode={mode}
      canWrite={canWrite}
      scope="tenant"
    >
      <div
        data-appearance-root
        data-theme={theme}
        data-mode={mode}
        style={themeVariables(theme, mode) as CSSProperties}
        className="min-h-dvh bg-bg text-ink"
      >
        <AppShell
          nav={buildNav(enabledModuleIds, enabledFeatureKeys, tenant.work_word)}
          businessName={tenant.business_name}
          businesses={businesses}
          email={email}
          name={name}
          plan={plan}
          brandLogoUrl={tenant.logo_url ?? null}
          badges={badges}
          notifications={notifications}
          canAddBusiness={canAddBusiness}
          availableSlots={availableSlots}
          slotsUnreadable={slotsUnreadable}
          canWrite={canWrite}
          canWriteContacts={canWriteContacts}
          showMoney={showMoney}
        >
          {children}
        </AppShell>
      </div>
    </AppearanceProvider>
  );
}
