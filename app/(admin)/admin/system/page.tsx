import type { Metadata } from "next";
import { AuditLogPanel } from "@/components/admin/system/AuditLogPanel";
import { ModulesPanel } from "@/components/admin/system/ModulesPanel";
import { SettingsPanel } from "@/components/admin/system/SettingsPanel";
import { SystemTabs, type SystemTab } from "@/components/admin/system/SystemTabs";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { PageHeader } from "@/components/shared/PageHeader";
import { getAdminSession } from "@/lib/auth/session";

export const metadata: Metadata = { title: "System" };

const TABS: SystemTab[] = ["modules", "audit-log", "settings"];

function resolveTab(value: string | undefined): SystemTab {
  return TABS.find((tab) => tab === value) ?? "modules";
}

export default async function AdminSystemPage({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string;
    action?: string;
    tenant?: string;
    sort?: string;
    dir?: string;
  }>;
}) {
  const session = await getAdminSession();
  if (!session.ok) return <ErrorBox error={session.error} showCode />;

  const params = await searchParams;
  const tab = resolveTab(params.tab);

  return (
    <>
      <PageHeader
        title="System"
        description="The platform itself. Modules, the audit log, and settings."
      />

      <div className="mb-6">
        <SystemTabs value={tab} />
      </div>

      {tab === "modules" ? <ModulesPanel /> : null}
      {tab === "audit-log" ? <AuditLogPanel params={params} /> : null}
      {tab === "settings" ? <SettingsPanel /> : null}
    </>
  );
}
