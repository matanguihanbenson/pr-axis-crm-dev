import type { Metadata } from "next";
import Link from "next/link";
import { Breadcrumbs } from "@/components/shared/Breadcrumbs";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { PageHeader } from "@/components/shared/PageHeader";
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
  if (!session.ok) return <ErrorBox error={session.error} showCode />;

  const supabase = await getServerSupabase();
  if (!supabase) return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} showCode />;

  const { tenantId } = await params;
  const queryParams = await searchParams;

  const tenant = await getTenantById(supabase, tenantId);
  if (!tenant.ok) return <ErrorBox error={tenant.error} showCode />;
  if (!tenant.data) return <ErrorBox error={{ code: "CRM_TENANT_NOT_FOUND" }} showCode />;

  const page = Math.max(1, Number(queryParams.page ?? "1") || 1);
  const log = await listTenantAuditLog(tenantId, {
    action: queryParams.action?.trim() || undefined,
    actorId: queryParams.actor?.trim() || undefined,
    from: queryParams.from ? `${queryParams.from}T00:00:00.000Z` : undefined,
    to: queryParams.to ? `${queryParams.to}T23:59:59.999Z` : undefined,
    page,
  });
  if (!log.ok) return <ErrorBox error={log.error} showCode />;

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
      <Breadcrumbs
        items={[
          { label: "Admin", href: "/admin" },
          { label: "Clients", href: "/admin/clients" },
          { label: tenant.data.business_name, href: `/admin/clients/${tenantId}` },
          { label: "Audit log" },
        ]}
      />

      <PageHeader
        title="Audit log"
        description={`Every action on ${tenant.data.business_name}, by an admin or by the client, newest first.`}
        actions={
          <Link
            href={`/admin/clients/${tenantId}?tab=actions`}
            className="text-sm text-accent underline-offset-2 hover:underline"
          >
            Back to the client
          </Link>
        }
      />

      <form method="get" className="mb-4 flex flex-wrap items-end gap-3">
        <label className="space-y-1">
          <span className="text-xs text-muted">Action</span>
          <input
            name="action"
            defaultValue={queryParams.action ?? ""}
            placeholder="contact.deleted"
            className="h-10 rounded-control border border-hairline bg-bg px-3 text-sm text-ink"
          />
        </label>
        <label className="space-y-1">
          <span className="text-xs text-muted">Actor</span>
          <select
            name="actor"
            defaultValue={queryParams.actor ?? ""}
            className="h-10 rounded-control border border-hairline bg-bg px-3 text-sm text-ink"
          >
            <option value="">Everyone</option>
            {actorOptions.map((actor) => (
              <option key={actor.id} value={actor.id}>
                {actor.label}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-xs text-muted">From</span>
          <input
            type="date"
            name="from"
            defaultValue={queryParams.from ?? ""}
            className="h-10 rounded-control border border-hairline bg-bg px-3 text-sm text-ink"
          />
        </label>
        <label className="space-y-1">
          <span className="text-xs text-muted">To</span>
          <input
            type="date"
            name="to"
            defaultValue={queryParams.to ?? ""}
            className="h-10 rounded-control border border-hairline bg-bg px-3 text-sm text-ink"
          />
        </label>
        <button
          type="submit"
          className="h-10 rounded-control border border-hairline bg-raised px-4 text-sm text-ink"
        >
          Filter
        </button>
        <Link
          href={`/admin/clients/${tenantId}/audit-log`}
          className="flex h-10 items-center px-2 text-xs text-muted hover:text-ink"
        >
          Clear
        </Link>
      </form>

      <Card>
        <CardBody>
          {log.data.rows.length === 0 ? (
            <p className="text-sm text-muted">No entries match those filters.</p>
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
                        <span className="ml-2 font-mono text-[11px] text-muted">{row.action}</span>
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
