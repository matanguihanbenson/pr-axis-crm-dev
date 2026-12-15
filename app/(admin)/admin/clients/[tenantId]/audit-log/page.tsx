import type { Metadata } from "next";
import Link from "next/link";
import { History } from "lucide-react";
import { AdminPageFailure } from "@/components/admin/AdminFailure";
import { TenantAuditFilters } from "@/components/admin/TenantAuditFilters";
import { EmptyState } from "@/components/shared/EmptyState";
import { PageHeader } from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { getAdminSession } from "@/lib/auth/session";
import { auditActionLabel } from "@/lib/clients/audit-label";
import { getTenantById } from "@/lib/db/tenants";
import { listTenantAuditActors, listTenantAuditLog } from "@/lib/db/tenant-audit";
import { getServerSupabase } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Audit log" };

type Search = {
  action?: string;
  actor?: string;
  from?: string;
  to?: string;
  page?: string;
};

export default async function TenantAuditLogPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenantId: string }>;
  searchParams: Promise<Search>;
}) {
  const session = await getAdminSession();
  if (!session.ok) return <AdminPageFailure error={session.error} />;

  const supabase = await getServerSupabase();
  if (!supabase) return <AdminPageFailure error={{ code: "CRM_CONFIG_MISSING" }} />;

  const { tenantId } = await params;
  const queryParams = await searchParams;
  const filtered = Boolean(
    queryParams.action || queryParams.actor || queryParams.from || queryParams.to,
  );

  const tenant = await getTenantById(supabase, tenantId);
  if (!tenant.ok) return <AdminPageFailure error={tenant.error} />;
  if (!tenant.data) return <AdminPageFailure error={{ code: "CRM_TENANT_NOT_FOUND" }} />;

  const page = Math.max(1, Number(queryParams.page ?? "1") || 1);
  const log = await listTenantAuditLog(tenantId, {
    action: queryParams.action?.trim() || undefined,
    actorId: queryParams.actor?.trim() || undefined,
    from: queryParams.from ? `${queryParams.from}T00:00:00.000Z` : undefined,
    to: queryParams.to ? `${queryParams.to}T23:59:59.999Z` : undefined,
    page,
  });
  if (!log.ok) return <AdminPageFailure error={log.error} tenantId={tenantId} />;

  const actors = await listTenantAuditActors(tenantId);
  const actorOptions = actors.ok ? actors.data : [];

  function pageHref(target: number): string {
    const next = new URLSearchParams();
    if (queryParams.action) next.set("action", queryParams.action);
    if (queryParams.actor) next.set("actor", queryParams.actor);
    if (queryParams.from) next.set("from", queryParams.from);
    if (queryParams.to) next.set("to", queryParams.to);
    next.set("page", String(target));
    return `/admin/clients/${tenantId}/audit-log?${next.toString()}`;
  }

  return (
    <>
      <PageHeader
        title="Audit log"
        description={`Every action on ${tenant.data.business_name}, by an admin or by the client, newest first.`}
        backHref={`/admin/clients/${tenantId}?tab=actions`}
        breadcrumbs={[
          { label: "Admin", href: "/admin" },
          { label: "Clients", href: "/admin/clients" },
          { label: tenant.data.business_name, href: `/admin/clients/${tenantId}` },
          { label: "Audit log" },
        ]}
        actions={
          <Link
            href={`/admin/clients/${tenantId}?tab=actions`}
            className="text-sm text-accent underline-offset-2 hover:underline"
          >
            Back to the client
          </Link>
        }
      />

      <TenantAuditFilters
        tenantId={tenantId}
        actors={actorOptions}
        initial={{
          action: queryParams.action ?? "",
          actor: queryParams.actor ?? "",
          from: queryParams.from ?? "",
          to: queryParams.to ?? "",
        }}
      />

      <Card>
        <CardBody>
          {log.data.rows.length === 0 ? (
            <EmptyState
              headingLevel={2}
              icon={History}
              title="No entries match those filters."
              action={
                filtered ? (
                  <Button size="sm" variant="secondary" href={`/admin/clients/${tenantId}/audit-log`}>
                    Clear filters
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted">
                    <th className="border-b border-hairline px-2 py-1.5">When</th>
                    <th className="border-b border-hairline px-2 py-1.5">Action</th>
                    <th className="border-b border-hairline px-2 py-1.5">Actor</th>
                    <th className="border-b border-hairline px-2 py-1.5">Target</th>
                  </tr>
                </thead>
                <tbody>
                  {log.data.rows.map((row) => (
                    <tr key={row.id}>
                      <td className="border-b border-hairline px-2 py-2 text-muted">
                        {formatDateTime(row.created_at)}
                      </td>
                      <td className="border-b border-hairline px-2 py-2 text-ink">
                        {auditActionLabel(row)}
                        <span className="ml-2 font-mono text-[0.6875rem] text-muted">{row.action}</span>
                      </td>
                      <td className="border-b border-hairline px-2 py-2 text-muted">
                        {row.actor ?? "Unknown"}
                      </td>
                      <td className="border-b border-hairline px-2 py-2 text-muted">
                        {row.target_type ?? "None"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
            <span>
              Page {log.data.page} of {log.data.pages}, {log.data.total} entries
            </span>
            <div className="flex gap-2">
              {log.data.page > 1 ? (
                <Link
                  href={pageHref(log.data.page - 1)}
                  className="rounded-control border border-hairline px-3 py-1.5 text-ink"
                >
                  Previous
                </Link>
              ) : null}
              {log.data.page < log.data.pages ? (
                <Link
                  href={pageHref(log.data.page + 1)}
                  className="rounded-control border border-hairline px-3 py-1.5 text-ink"
                >
                  Next
                </Link>
              ) : null}
            </div>
          </div>
        </CardBody>
      </Card>
    </>
  );
}
