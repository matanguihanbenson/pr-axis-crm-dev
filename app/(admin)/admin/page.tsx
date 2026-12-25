import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Activity, CircleCheck, CircleAlert, Settings2 } from "lucide-react";
import { ClearLockoutButton } from "@/components/admin/ClearLockoutButton";
import { Badge } from "@/components/ui/Badge";
import { AdminPageFailure } from "@/components/admin/AdminFailure";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { DataTable, parseSort, type Column } from "@/components/shared/DataTable";
import { EmptyState } from "@/components/shared/EmptyState";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { RowActions } from "@/components/shared/RowActions";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusDot } from "@/components/shared/StatusDot";
import { getAdminSession } from "@/lib/auth/session";
import {
  listHealthEvents,
  listTenantHealth,
  listTimerRuns,
  type TenantHealthRow,
} from "@/lib/db/health";
import { getServerSupabase } from "@/lib/supabase/server";
import { tenantHealthState } from "@/lib/health/status";
import { formatRelative } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Dashboard" };

const PLATFORM_CHECKS = [
  { key: "NEXT_PUBLIC_SUPABASE_URL", label: "Database URL" },
  { key: "SUPABASE_SERVICE_ROLE_KEY", label: "Service role key" },
  { key: "CREDENTIALS_ENCRYPTION_KEY", label: "Credential encryption key" },
];

export default async function AdminDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ sort?: string; dir?: string }>;
}) {
  const params = await searchParams;
  const session = await getAdminSession();
  if (!session.ok) return <AdminPageFailure error={session.error} />;

  const supabase = await getServerSupabase();
  if (!supabase) return <AdminPageFailure error={{ code: "CRM_CONFIG_MISSING" }} />;

  const [health, events, timerRuns] = await Promise.all([
    listTenantHealth(supabase),
    listHealthEvents(supabase, { openOnly: true }),
    listTimerRuns(supabase),
  ]);

  if (!health.ok) return <AdminPageFailure error={health.error} />;
  if (!events.ok) return <AdminPageFailure error={events.error} />;
  if (!timerRuns.ok) return <AdminPageFailure error={timerRuns.error} />;

  const since = Date.now() - 24 * 60 * 60_000;
  const timerCount = timerRuns.data.filter(
    (run) => Date.parse(run.ran_at) >= since,
  ).length;
  const timerLine =
    timerCount === 0
      ? "No timer run did work in the last 24 hours."
      : `Timer runs in the last 24 hours: ${timerCount}.`;

  const columns: Column<TenantHealthRow>[] = [
    {
      key: "name",
      header: "Client",
      sortValue: (row) => row.business_name.toLowerCase(),
      render: (row) => <Link href={`/admin/clients/${row.tenant_id}`} className="font-medium text-ink hover:underline">{row.business_name}</Link>,
    },
    { key: "health", header: "Health", render: (row) => <StatusDot state={tenantHealthState(row)} /> },
    {
      key: "heartbeat",
      header: "Heartbeat",
      sortValue: (row) => row.last_heartbeat ?? "",
      render: (row) => <span className="text-muted">{formatRelative(row.last_heartbeat)}</span>,
    },
    {
      key: "sent",
      header: "Sent 24h",
      sortValue: (row) => row.messages_sent_24h,
      render: (row) => <span className="tabular-nums text-muted">{row.messages_sent_24h}</span>,
    },
    {
      key: "failed",
      header: "Failed 24h",
      sortValue: (row) => row.messages_failed_24h,
      render: (row) => (
        <span className={row.messages_failed_24h > 0 ? "tabular-nums text-danger" : "tabular-nums text-muted"}>
          {row.messages_failed_24h}
        </span>
      ),
    },
    {
      key: "errors",
      header: "Open errors",
      sortValue: (row) => row.open_errors,
      render: (row) => (
        <span className={row.open_errors > 0 ? "tabular-nums text-danger" : "tabular-nums text-muted"}>
          {row.open_errors}
        </span>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Dashboard"
        actions={<Button size="sm" href="/admin/clients" variant="secondary">Clients</Button>}
        description="The whole system at a glance."
        info={
          <InfoPopover
            title="Dashboard"
            label="Dashboard"
            body="The whole system at a glance. Every tenant, the automation engine, and the open errors. Check this first."
          />
        }
      />

      <Card>
        <CardHeader
          title="Clients"
          icon={<Activity className="size-4" />}
          description={`Health, delivery in the last 24 hours and unresolved errors. ${timerLine}`}
          action={<a href="#open-errors" className="touch-target inline-flex items-center text-xs text-accent hover:underline">Open errors</a>}
        />
        <CardBody flush className="border-t border-hairline">
          <DataTable
            embedded
            columns={columns}
            rows={health.data}
            getRowKey={(row) => row.tenant_id}
            actions={(row) => (
              <RowActions
                name={row.business_name}
                items={[{ label: "Open client", icon: "company", href: `/admin/clients/${row.tenant_id}` }]}
              />
            )}
            sort={parseSort(params, { key: "name", direction: "asc" })}
            sortBasePath="/admin"
            sortParams={params}
            empty={
              <EmptyState
                icon={Activity}
                title="No clients to check"
                description="Once a tenant exists, its heartbeat, send counts, and open errors appear here."
                action={
                  <Button size="sm" variant="secondary" href="/admin/clients">
                    Open clients
                  </Button>
                }
              />
            }
          />
        </CardBody>
      </Card>

      <section id="open-errors" className="mt-4 scroll-mt-32">
        <Card>
          <CardHeader
            title="Open errors"
            icon={<CircleAlert className="size-4" />}
            description="Newest first. Resolving keeps the record for 30 days."
          />
          <CardBody flush className="border-t border-hairline">
            {events.data.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  icon={CircleCheck}
                  title="No open errors"
                  description="Failed sends, broken connections, and workflow failures would be listed here with the code and the detail."
                />
              </div>
            ) : (
              <ul className="divide-y divide-hairline">
                {events.data.map((event) => (
                  <li key={event.id} className="px-4 py-3 wrap-anywhere">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs wrap-anywhere text-danger">{event.code}</span>
                      <Badge tone={event.severity === "critical" ? "danger" : "warn"}>{event.severity}</Badge>
                      <span className="text-xs text-muted">{event.occurrences} times</span>
                      <span className="text-xs text-muted">last {formatRelative(event.last_seen_at)}</span>
                      {event.code === "CRM_LOGIN_LOCKED_OUT" &&
                      typeof event.detail.email === "string" ? (
                        <div className="ml-auto">
                          <ClearLockoutButton email={event.detail.email} eventId={event.id} />
                        </div>
                      ) : null}
                    </div>
                    <p className="mt-1 text-sm text-ink">{event.message}</p>
                    {event.workflow ? (
                      <p className="text-xs wrap-anywhere text-muted">Workflow: {event.workflow}</p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </section>

      <Card className="mt-4">
        <CardHeader title="Platform" icon={<Settings2 className="size-4" />} description="Required settings" />
        <CardBody className="border-t border-hairline">
          <ul className="grid gap-x-6 gap-y-2 lg:grid-cols-3">
            {PLATFORM_CHECKS.map((check) => {
              const present = Boolean(process.env[check.key]);
              return (
                <li key={check.key} className="flex items-center justify-between gap-3 text-xs">
                  <span className="text-muted">{check.label}</span>
                  <StatusDot state={present ? "healthy" : "down"} label={present ? "Set" : "Missing"} />
                </li>
              );
            })}
          </ul>
        </CardBody>
      </Card>
    </>
  );
}
