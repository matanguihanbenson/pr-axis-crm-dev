import type { ReactNode } from "react";
import { ClientAppFrame } from "@/components/client/ClientAppFrame";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { can } from "@/lib/auth/roles";
import {
  getClientSession,
  getEnabledFeatureKeys,
  getEnabledModuleIds,
} from "@/lib/auth/session";

// Tenant pages are per-request, always. Nothing in the client app may be
// prerendered or cached across visitors (spec 3.6, tenant isolation).
export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function ClientLayout({ children }: { children: ReactNode }) {
  const session = await getClientSession();

  if (!session.ok) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-6">
        <ErrorBox error={session.error} />
      </main>
    );
  }

  const { tenant, role, businesses } = session.data;
  const [enabled, enabledFeatures] = await Promise.all([
    getEnabledModuleIds(tenant.id),
    getEnabledFeatureKeys(tenant.id),
  ]);

  return (
    <ClientAppFrame
      tenant={tenant}
      businesses={businesses}
      email={session.data.email}
      enabledModuleIds={enabled}
      enabledFeatureKeys={enabledFeatures}
      canWrite={can(role, "settings.write")}
    >
      {children}
    </ClientAppFrame>
  );
}
