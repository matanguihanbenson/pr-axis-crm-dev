import type { Metadata } from "next";
import Link from "next/link";
import {
  Archive,
  Building2,
  CircleCheck,
  PauseCircle,
  SearchX,
  TriangleAlert,
} from "lucide-react";
import { AdminPageFailure } from "@/components/admin/AdminFailure";
import { ClientRowActions } from "@/components/admin/clients/ClientRowActions";
import { BulkActionsBar } from "@/components/admin/clients/BulkActionsBar";
import { ClientsToolbar } from "@/components/admin/clients/ClientsToolbar";
import { CreatedBanner } from "@/components/admin/clients/CreatedBanner";
import { RowNavigator } from "@/components/shared/RowNavigator";
import { DataTable, parseSort, type Column } from "@/components/shared/DataTable";
import { SelectionProvider } from "@/components/shared/DataTableSelection";
import { EmptyState } from "@/components/shared/EmptyState";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusDot } from "@/components/shared/StatusDot";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { getAdminSession } from "@/lib/auth/session";
import { STATUS_LABEL, statusTone } from "@/lib/clients/status";
import {
  listTenants,
  type ClientFilters,
  type ClientRowWithHealth,
  type ClientSortKey,
  type ClientTab,
} from "@/lib/db/clients";
import { MODULES, getModule } from "@/lib/modules";
import { PLAN_LABEL } from "@/lib/plans";
import { getServerSupabase } from "@/lib/supabase/server";
import { cn } from "@/lib/utils/cn";
import { formatDateTime, formatRelative } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Clients" };

const PROVIDER_LABEL = { plivo: "Plivo", twilio: "Twilio" } as const;
const SORT_KEYS: ClientSortKey[] = ["business", "plan", "status", "heartbeat", "health"];
const PAGE_SIZE = 20;

type Params = Record<string, string | undefined>;

function href(params: Params, patch: Record<string, string | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...params, ...patch })) {
    if (value) query.set(key, value);
  }
  if (patch.page === undefined) query.delete("page");
  const text = query.toString();
  return `/admin/clients${text ? `?${text}` : ""}`;
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function pageNumbers(page: number, totalPages: number): number[] {
  const pages = new Set([1, totalPages, page - 1, page, page + 1]);
  return [...pages].filter((value) => value >= 1 && value <= totalPages).sort((a, b) => a - b);
}

export default async function AdminClientsPage({
  searchParams,
}: {
  searchParams: Promise<Params>;
}) {
  const raw = await searchParams;
  const session = await getAdminSession();
  if (!session.ok) return <AdminPageFailure error={session.error} />;

  const supabase = await getServerSupabase();
  if (!supabase) return <AdminPageFailure error={{ code: "CRM_CONFIG_MISSING" }} />;

  const tab: ClientTab = raw.tab === "offboarded" ? "offboarded" : "clients";
  const sortKey = SORT_KEYS.includes((raw.sort ?? "") as ClientSortKey)
    ? (raw.sort as ClientSortKey)
    : "health";
  const page = Math.max(1, Number(raw.page ?? "1") || 1);

  const filters: ClientFilters = {
    search: raw.q,
    tab,
    status: raw.status,
    plan: raw.plan,
    provider: raw.provider,
    health: raw.health,
    a2pStatus: raw.a2p,
    module: raw.module,
    attention: raw.attention === "1",
  };

  const result = await listTenants(supabase, {
    ...filters,
    sort: { key: sortKey, direction: raw.dir === "desc" ? "desc" : "asc" },
    page,
    pageSize: PAGE_SIZE,
  });

  if (!result.ok) {
    return (
      <>
        <PageHeader
          title="Clients"
          description="Every client business on the platform."
          breadcrumbs={[{ label: "Admin", href: "/admin" }, { label: "Clients" }]}
        />
        <AdminPageFailure error={result.error} />
      </>
    );
  }

  const { rows, total, counts, summary } = result.data;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hasFilters = Boolean(
    raw.q || raw.status || raw.plan || raw.provider || raw.health || raw.a2p || raw.module || raw.attention,
  );
  const sort = parseSort({ sort: raw.sort, dir: raw.dir }, { key: "health", direction: "asc" });
  const defaults = { tab, q: raw.q };

  const columns: Column<ClientRowWithHealth>[] = [
    {
      key: "business",
      header: "Business",
      sortable: true,
      render: (row) => (
        <span className="flex items-center gap-2.5">
          {row.logo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={row.logo_url}
              alt=""
              width={32}
              height={32}
              className="h-8 w-8 shrink-0 rounded-control border border-hairline object-cover"
            />
          ) : (
            <span
              aria-hidden="true"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control bg-raised text-[0.6875rem] font-semibold text-ink"
            >
              {initials(row.business_name)}
            </span>
          )}
          <span className="min-w-0">
            <Link
              href={`/admin/clients/${row.id}`}
              className="block truncate text-sm font-semibold text-ink hover:underline"
            >
              {row.business_name}
            </Link>
            <span className="block truncate text-xs text-muted">{row.contact_name ?? "-"}</span>
          </span>
        </span>
      ),
    },
    {
      key: "health",
      header: "Health",
      sortable: true,
      render: (row) => <StatusDot state={row.health} />,
    },
    {
      key: "heartbeat",
      header: "Last heartbeat",
      sortable: true,
      render: (row) =>
        row.lastHeartbeat ? (
          <span className="text-sm text-muted" title={formatDateTime(row.lastHeartbeat)}>
            {formatRelative(row.lastHeartbeat)}
          </span>
        ) : (
          <span className="text-sm text-muted">Never</span>
        ),
    },
    {
      key: "status",
      header: "Status",
      sortable: true,
      render: (row) => <Badge tone={statusTone(row.status)}>{STATUS_LABEL[row.status]}</Badge>,
    },
    {
      key: "plan",
      header: "Plan",
      sortable: true,
      render: (row) => <span className="text-sm text-ink">{PLAN_LABEL[row.plan]}</span>,
    },
    {
      key: "modules",
      header: "Modules",
      render: (row) => (
        <span className="text-sm text-muted" title={row.moduleIds.map((id) => getModule(id)?.name ?? id).join(", ")}>
          {row.moduleIds.length} on
        </span>
      ),
    },
    {
      key: "phone",
      header: "Phone",
      render: (row) =>
        row.contact_phone ? (
          <span className="text-sm text-ink">{row.contact_phone}</span>
        ) : (
          <span className="text-muted">-</span>
        ),
    },
    {
      key: "provider",
      header: "Provider",
      render: (row) =>
        row.provider ? (
          <span className="text-sm text-ink">{PROVIDER_LABEL[row.provider]}</span>
        ) : (
          <span className="text-muted">-</span>
        ),
    },
    {
      key: "actions",
      header: "",
      // Stacked, the menu sits in the client name band instead of a band of its own.
      className: "w-12 max-xl:absolute max-xl:right-1 max-xl:top-1",
      render: (row) => (
        <ClientRowActions tenantId={row.id} name={row.business_name} status={row.status} tab={tab} />
      ),
    },
  ];

  const emptyState =
    tab === "offboarded" ? (
      <EmptyState
        icon={Archive}
        title="No offboarded clients"
        description="Offboarded clients will appear here. Their data is kept."
      />
    ) : counts.clients === 0 ? (
      <EmptyState
        icon={Building2}
        title="No clients yet"
        description="Add your first client to see them here."
        action={
          <Button href="/admin/clients/new" variant="primary">
            Add client
          </Button>
        }
      />
    ) : (
      <EmptyState
        icon={SearchX}
        title="No clients match"
        description="Try a different search or clear the filters."
        action={
          <Button
            href={href(defaults, { q: undefined, status: undefined, plan: undefined, provider: undefined, health: undefined, a2p: undefined, module: undefined, attention: undefined })}
            variant="secondary"
            size="sm"
          >
            Clear filters
          </Button>
        }
      />
    );

  const targets = rows.map((row) => ({
    id: row.id,
    name: row.business_name,
    status: row.status,
  }));
  const stats = [
    {
      label: "Total clients",
      value: summary.total,
      href: "/admin/clients",
      active: !raw.status && !raw.attention,
      icon: Building2,
      tile: "bg-muted/10 text-muted",
      valueClass: "text-ink",
    },
    {
      label: "Active",
      value: summary.active,
      href: href(defaults, { status: "active", attention: undefined }),
      active: raw.status === "active",
      icon: CircleCheck,
      tile: "bg-ok/10 text-ok",
      valueClass: "text-ink",
    },
    {
      label: "Paused",
      value: summary.paused,
      href: href(defaults, { status: "paused", attention: undefined }),
      active: raw.status === "paused",
      icon: PauseCircle,
      tile: "bg-warn/10 text-warn",
      valueClass: "text-ink",
    },
    {
      label: "Needs attention",
      value: summary.needsAttention,
      href: href(defaults, { attention: "1", status: undefined }),
      active: raw.attention === "1",
      icon: TriangleAlert,
      tile:
        summary.needsAttention > 0 ? "bg-danger/10 text-danger" : "bg-muted/10 text-muted",
      valueClass: summary.needsAttention > 0 ? "text-danger" : "text-muted",
    },
  ];

  return (
    <>
      <PageHeader
        title="Clients"
        description="Every client business on the platform."
        breadcrumbs={[{ label: "Admin", href: "/admin" }, { label: "Clients" }]}
        info={
          <InfoPopover
            title="Clients"
            label="Clients"
            body="Every client business on the platform. Click a row to open that client, see its modules, its health, and its settings. Shortcuts: / focuses search, Escape clears."
          />
        }
        actions={
          <Button size="sm" href="/admin/clients/new" variant="primary">
            Add client
          </Button>
        }
      />

      <CreatedBanner />

      <div className="mb-4 flex flex-wrap items-center gap-x-4 border-b border-hairline">
        {[
          { key: "clients" as const, label: "Clients", count: counts.clients },
          { key: "offboarded" as const, label: "Offboarded", count: counts.offboarded },
        ].map((item) => (
          <Link
            key={item.key}
            href={href(defaults, { tab: item.key === "offboarded" ? "offboarded" : undefined, status: undefined, attention: undefined })}
            aria-current={tab === item.key ? "page" : undefined}
            className={cn(
              "-mb-px inline-flex min-h-11 items-center border-b-2 px-1 text-sm sm:min-h-0 sm:pb-2",
              tab === item.key
                ? "border-accent font-semibold text-accent"
                : "border-transparent text-muted hover:text-ink",
            )}
          >
            {item.label} ({item.count})
          </Link>
        ))}
      </div>

      {tab === "clients" ? (
        <div className="mb-4 grid grid-cols-2 gap-px overflow-hidden rounded-card border border-hairline bg-hairline lg:grid-cols-4">
          {stats.map((stat) => {
            const Glyph = stat.icon;
            return (
              <Link
                key={stat.label}
                href={stat.href}
                aria-current={stat.active ? "true" : undefined}
                className={cn(
                  "flex min-w-0 items-center justify-between gap-2 bg-surface p-3 transition-colors focus-visible:-outline-offset-2 sm:px-4",
                  stat.active
                    ? "inset-ring-1 inset-ring-accent"
                    : "hover:bg-raised",
                )}
              >
                <span className="min-w-0">
                  <span
                    className={cn(
                      "block text-lg font-semibold tabular-nums wrap-anywhere",
                      stat.valueClass,
                    )}
                  >
                    {stat.value}
                  </span>
                  <span className="mt-0.5 block text-xs text-muted">{stat.label}</span>
                </span>
                <span
                  aria-hidden="true"
                  className={cn(
                    "hidden size-8 shrink-0 items-center justify-center rounded-control sm:flex",
                    stat.tile,
                  )}
                >
                  <Glyph className="size-4" />
                </span>
              </Link>
            );
          })}
        </div>
      ) : (
        <p className="mb-4 text-xs text-muted">
          These clients are offboarded. Their data is kept. Restore one to bring it back.
        </p>
      )}

      <ClientsToolbar
        tab={tab}
        moduleOptions={MODULES.map((module) => ({ id: module.id, name: module.name }))}
        resultCount={total}
        hasFilters={hasFilters}
        attentionCount={summary.needsAttention}
        attention={raw.attention === "1"}
      />

      <SelectionProvider key={`${tab}-${page}-${raw.q ?? ""}-${raw.status ?? ""}-${raw.attention ?? ""}`} ids={rows.map((row) => row.id)}>
        <BulkActionsBar targets={targets} tab={tab} />
        <RowNavigator>
          <DataTable
            columns={columns}
            rows={rows}
            getRowKey={(row) => row.id}
            rowLabel={(row) => row.business_name}
            rowHref={(row) => `/admin/clients/${row.id}`}
            select
            sort={sort}
            sortBasePath="/admin/clients"
            sortParams={{ ...raw, sort: undefined, dir: undefined }}
            empty={emptyState}
          />
        </RowNavigator>
      </SelectionProvider>

      {total > 0 ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-muted">
          <span>
            Showing {total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1} to{" "}
            {Math.min(page * PAGE_SIZE, total)} of {total} {total === 1 ? "client" : "clients"}
          </span>
          <nav aria-label="Pagination" className="flex flex-wrap items-center gap-1">
            <Link
              href={href(raw, { page: String(Math.max(1, page - 1)) })}
              aria-disabled={page === 1}
              className={cn(
                "rounded-control border border-hairline px-2 py-1",
                page === 1 ? "pointer-events-none opacity-50" : "hover:text-ink",
              )}
            >
              Prev
            </Link>
            {pageNumbers(page, totalPages).map((number, index, list) => (
              <span key={number} className="flex items-center gap-1">
                {index > 0 && number - list[index - 1]! > 1 ? <span>…</span> : null}
                <Link
                  href={href(raw, { page: String(number) })}
                  aria-current={number === page ? "page" : undefined}
                  className={cn(
                    "rounded-control border px-2 py-1",
                    number === page
                      ? "border-accent/60 bg-accent/10 text-accent"
                      : "border-hairline hover:text-ink",
                  )}
                >
                  {number}
                </Link>
              </span>
            ))}
            <Link
              href={href(raw, { page: String(Math.min(totalPages, page + 1)) })}
              aria-disabled={page === totalPages}
              className={cn(
                "rounded-control border border-hairline px-2 py-1",
                page === totalPages ? "pointer-events-none opacity-50" : "hover:text-ink",
              )}
            >
              Next
            </Link>
          </nav>
        </div>
      ) : null}
    </>
  );
}
