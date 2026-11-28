import type { CSSProperties, ReactNode } from "react";
import { AppShell } from "@/components/client/AppShell";
import { AppearanceProvider } from "@/components/shared/AppearanceProvider";
import { buildNav } from "@/lib/modules";
import { defaultMode, defaultTheme, themeVariables } from "@/lib/themes";
import type { Tenant } from "@/lib/db/types";

/** The client app's branded frame, with the navigation built from the tenant's modules. */
export function ClientAppFrame({
  tenant,
  email,
  enabledModuleIds,
  canWrite,
  children,
}: {
  tenant: Tenant;
  email: string;
  enabledModuleIds: readonly string[];
  canWrite: boolean;
  children: ReactNode;
}) {
  // A database that has not run the theme migration yet still renders, in the
  // documented default, instead of an empty attribute.
  const theme = tenant.theme ?? defaultTheme;
  const mode = tenant.mode ?? defaultMode;

  return (
    <AppearanceProvider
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
          nav={buildNav(enabledModuleIds)}
          businessName={tenant.business_name}
          email={email}
        >
          {children}
        </AppShell>
      </div>
    </AppearanceProvider>
  );
}
