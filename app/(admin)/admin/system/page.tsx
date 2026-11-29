import type { Metadata } from "next";
import { AuditLogPanel } from "@/components/admin/system/AuditLogPanel";
import { ModulesPanel } from "@/components/admin/system/ModulesPanel";
import { RegistryPanel } from "@/components/admin/system/RegistryPanel";
import { SettingsPanel } from "@/components/admin/system/SettingsPanel";
import { SystemTabs, type SystemTab } from "@/components/admin/system/SystemTabs";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { PageHeader } from "@/components/shared/PageHeader";
import { getAdminSession } from "@/lib/auth/session";
import { AppError, ERROR_CODES, type ErrorCode } from "@/lib/errors";
import { listProviders } from "@/lib/providers/registry";

export const metadata: Metadata = { title: "System" };

const TABS: SystemTab[] = ["modules", "audit-log", "settings", "providers"];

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
    connect_error?: string;
    audit_error?: string;
  }>;
}) {
  const session = await getAdminSession();
  if (!session.ok) return <ErrorBox error={session.error} showCode />;

  const params = await searchParams;
  const tab = resolveTab(params.tab);
  const rawConnectError = params.connect_error?.trim();
  const connectError = rawConnectError
    ? rawConnectError === "1"
      ? "The provider connection did not complete. No provider message was returned."
      : rawConnectError
    : null;
  const auditError =
    params.audit_error && (ERROR_CODES as readonly string[]).includes(params.audit_error)
      ? new AppError(params.audit_error as ErrorCode)
      : null;

  return (
    <>
      <PageHeader
        title="System"
        description="The platform itself. Modules, the audit log, and settings."
      />

      {connectError || auditError ? (
        <div className="mb-4 space-y-2">
          {connectError ? (
            <div
              role="alert"
              className="rounded-card border border-danger/30 bg-danger/5 px-4 py-3"
            >
              <p className="text-xs font-medium text-danger">Provider connection failed</p>
              <p className="mt-1 text-sm text-ink">{connectError}</p>
            </div>
          ) : null}
          {auditError ? <ErrorBox error={auditError} showCode /> : null}
        </div>
      ) : null}

      <div className="mb-6">
        <SystemTabs value={tab} />
      </div>

      {tab === "modules" ? <ModulesPanel /> : null}
      {tab === "audit-log" ? <AuditLogPanel params={params} /> : null}
      {tab === "settings" ? <SettingsPanel /> : null}
      {tab === "providers" ? <RegistryPanel providers={await listProviders()} /> : null}
    </>
  );
}
