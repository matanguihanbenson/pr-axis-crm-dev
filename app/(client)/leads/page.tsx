import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Inbox } from "lucide-react";
import { LeadBulkActions } from "@/components/client/LeadBulkActions";
import { LeadFilters } from "@/components/client/LeadFilters";
import { SelectionProvider } from "@/components/shared/DataTableSelection";
import { Badge } from "@/components/ui/Badge";
import { DataTable, parseSort, type Column } from "@/components/shared/DataTable";
import { RowNavigator } from "@/components/shared/RowNavigator";
import { DetailTabs } from "@/components/shared/DetailTabs";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { PageError, PanelError } from "@/components/shared/PageError";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageHeader } from "@/components/shared/PageHeader";
import { Pagination } from "@/components/shared/Pagination";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { dateInZone } from "@/lib/booking";
import { followUpAssignees } from "@/lib/db/follow-up";
import {
  countLeadsNeedingAttention,
  leadTabCounts,
  listLeadSources,
  listLeads,
  pickUpLaterLeads,
  type LeadRow,
} from "@/lib/db/leads";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { listStages } from "@/lib/db/pipeline";
import { getServerSupabase } from "@/lib/supabase/server";
import {
  LEAD_EMPTY_COPY,
  LEAD_GROUP_LABELS,
  LEAD_GROUP_ORDER,
  leadDueLabel,
  leadEmptyKind,
  leadGroupKey,
  leadWonShort,
  type LeadTab,
} from "@/lib/leads";
import { formatDate, formatRelative } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Leads" };

const PAGE_SIZE = 50;

type SearchParams = {
  tab?: string;
  q?: string;
  source?: string;
  stage?: string;
  owner?: string;
  due?: string;
  sort?: string;
  dir?: string;
  page?: string;
};

const TABS: Array<{ value: LeadTab; label: string }> = [
  { value: "open", label: "Open" },
  { value: "later", label: "Later" },
  { value: "won", label: "Won" },
  { value: "lost", label: "Lost" },
  { value: "all", label: "All" },
];

function readTab(value: string | undefined): LeadTab {
  return TABS.find((tab) => tab.value === value)?.value ?? "open";
}

function readDue(value: string | undefined): "today" | "overdue" | "none" | undefined {
  return value === "today" || value === "overdue" || value === "none" ? value : undefined;
}

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const session = await getClientSession();
  if (!session.ok) {
    const failure = await logPageFailure(
      session.error instanceof AppError
        ? session.error
        : new AppError("CRM_PAGE_LOAD_FAILED"),
      { module: "leads" },
    );
    return <PageError failure={failure} />;
  }

  const { tenant, role } = session.data;
  if (!isClientRole(role)) notFound();
  await requireFeatureEnabled(tenant.id, "core_crm", "leads");

  const supabase = await getServerSupabase();
  if (!supabase) {
    return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} showCode={role === "praxis_admin"} />;
  }

  const params = await searchParams;
  const tab = readTab(params.tab);
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const today = dateInZone(new Date(), tenant.timezone ?? "UTC");
  await pickUpLaterLeads(supabase, tenant.id);

  const [leads, counts, attention, sources, stages, members] = await Promise.all([
    listLeads(supabase, tenant.id, {
      tab,
      today,
      search: params.q,
      source: params.source,
      stage: params.stage,
      owner: params.owner,
      due: readDue(params.due),
      limit: PAGE_SIZE,
      offset: (page - 1) * PAGE_SIZE,
      sort: params.sort,
      dir: params.dir === "asc" ? "asc" : "desc",
    }),
    leadTabCounts(supabase, tenant.id),
    countLeadsNeedingAttention(supabase, tenant.id, today),
    listLeadSources(supabase, tenant.id),
    listStages(supabase, tenant.id),
    followUpAssignees(supabase),
  ]);

  // Each panel answers for itself. One failed read shows its own small error
  // and every read that worked still renders, so a page never disappears.
  const toolbarFailure = [sources, stages, members].find((result) => !result.ok);
  const filtersPanel =
    toolbarFailure && !toolbarFailure.ok ? (
      <PanelError
        failure={await logPageFailure(toolbarFailure.error, {
          tenantId: tenant.id,
          module: "leads",
        })}
      />
    ) : sources.ok && stages.ok && members.ok ? (
      <LeadFilters
        sources={sources.data.map((row) => ({ value: row.key, label: row.label }))}
        stages={stages.data.map((stage) => ({ value: stage.id, label: stage.name }))}
        owners={members.data.map((member) => ({ value: member.id, label: member.label }))}
        initial={{
          q: params.q ?? "",
          source: params.source ?? "",
          stage: params.stage ?? "",
          owner: params.owner ?? "",
          due: readDue(params.due) ?? "",
        }}
      />
    ) : null;

  const tabsPanel = counts.ok ? (
    <div className="overflow-x-auto">
      <DetailTabs
        active={tab}
        basePath="/leads"
        tabs={TABS.map((entry) => ({
          value: entry.value,
          label: `${entry.label} (${counts.data[entry.value]})`,
        }))}
      />
    </div>
  ) : (
    <PanelError
      failure={await logPageFailure(counts.error, { tenantId: tenant.id, module: "leads" })}
    />
  );

  const sourceLabels = new Map(
    sources.ok ? sources.data.map((row) => [row.key, row.label]) : [],
  );
  const ownerLabels = new Map(
    members.ok ? members.data.map((row) => [row.id, row.label]) : [],
  );
  const attentionCount = attention.ok ? attention.data : 0;

  const wonColumn: Column<LeadRow> = {
    key: "won",
    header: "Won",
    render: (row) => (
      <span className="text-muted">{leadWonShort(row.won_at, tenant.timezone ?? "UTC")}</span>
    ),
  };

  const columns: Column<LeadRow>[] = [
    {
      key: "name",
      header: "Name",
      sortValue: (row) => row.name.toLowerCase(),
      render: (row) => (
        <div>
          <span className="font-medium text-ink">{row.name}</span>
          {tab === "later" ? (
            <span className="ml-2 align-middle">
              <Badge>Later</Badge>
            </span>
          ) : null}
          {row.company_name ? (
            <p className="text-xs text-muted md:hidden">{row.company_name}</p>
          ) : null}
        </div>
      ),
    },
    {
      key: "source",
      header: "Source",
      sortValue: (row) => row.source,
      render: (row) => (
        <span className="text-muted">{sourceLabels.get(row.source) ?? row.source}</span>
      ),
    },
    {
      key: "stage",
      header: "Stage",
      render: (row) => (
        <span className="text-muted">
          {row.stage_name ?? (row.lifecycle === "lead" ? "None" : "Not on the board")}
        </span>
      ),
    },
    {
      key: "next",
      header: "Next step",
      render: (row) => {
        if (row.lifecycle !== "lead") {
          return <span className="text-muted">Not on the board</span>;
        }
        const due = leadDueLabel(
          row.action_due,
          today,
          row.action_due ? formatDate(row.action_due) : "",
        );
        return (
          <div>
            <p className={row.next_action ? "text-ink" : "text-warn"}>
              {row.next_action ?? "No next step"}
            </p>
            <p className={due.tone === "danger" ? "text-xs text-danger" : "text-xs text-muted"}>
              {due.text}
            </p>
          </div>
        );
      },
    },
    ...(tab === "won" ? [wonColumn] : []),
    {
      key: "owner",
      header: "Owner",
      render: (row) => (
        <span className="text-muted">
          {row.action_owner ? (ownerLabels.get(row.action_owner) ?? "Unassigned") : "Unassigned"}
        </span>
      ),
    },
    {
      key: "activity",
      header: "Last activity",
      sortValue: (row) => row.last_activity_at ?? "",
      render: (row) => (
        <span className="text-muted">{formatRelative(row.last_activity_at)}</span>
      ),
    },
    {
      key: "came",
      header: "Came in",
      sortValue: (row) => row.created_at,
      render: (row) => <span className="text-muted">{formatDate(row.created_at)}</span>,
    },
  ];

  const empty = LEAD_EMPTY_COPY[
    leadEmptyKind({
      tab,
      searching: Boolean(params.q?.trim()),
      filtered: Boolean(params.source || params.stage || params.owner || params.due),
      allCount: counts.ok ? counts.data.all : leads.ok ? leads.data.total : 0,
    })
  ];

  const pageCount = leads.ok ? Math.max(1, Math.ceil(leads.data.total / PAGE_SIZE)) : 1;
  const pageHref = (target: number) => {
    const query = new URLSearchParams();
    for (const [name, value] of Object.entries(params)) {
      if (name === "page" || value === undefined) continue;
      query.set(name, value);
    }
    if (target > 1) query.set("page", String(target));
    const text = query.toString();
    return text ? `/leads?${text}` : "/leads";
  };

  return (
    <>
      <PageHeader
        title="Leads"
        description="Everyone who came in, and the next step for each one."
        info={
          <InfoPopover
            title="Leads"
            label="Leads"
            body="A lead is a person who came in. Move the lead through your stages. When the work is won, press Mark won and the person moves to Contacts."
          />
        }
      />

      <div className="space-y-4">
        {filtersPanel}
        {tabsPanel}

        {leads.ok ? (
          <SelectionProvider ids={leads.data.rows.map((row) => row.id)}>
            <div className="space-y-3">
              <LeadBulkActions
                leads={leads.data.rows.map((row) => ({
                  id: row.id,
                  name: row.name,
                  phone: row.phone,
                  email: row.email,
                  companyId: row.company_id,
                  companyName: row.company_name,
                  notes: row.notes,
                  lifecycle: row.lifecycle,
                }))}
              />
              <RowNavigator>
              <DataTable
            columns={columns}
            rows={leads.data.rows}
            getRowKey={(row) => row.id}
            rowHref={(row) => `/leads/${row.id}`}
            select
            rowLabel={(row) => row.name}
            sort={parseSort(params, { key: "came", direction: "desc" })}
            sortBasePath="/leads"
            sortParams={params}
            group={
              tab === "open" && !params.q?.trim()
                ? {
                    by: (row) => leadGroupKey(row.action_due, today),
                    order: LEAD_GROUP_ORDER,
                    render: (key, rows) => (
                      <div className="flex items-center justify-between gap-3">
                        <span className={key === "none" ? "text-xs font-medium text-muted" : "text-xs font-medium text-ink"}>
                          {LEAD_GROUP_LABELS[key as keyof typeof LEAD_GROUP_LABELS]}
                        </span>
                        <span className="text-xs tabular-nums text-muted">
                          {rows.length}
                          {key === "attention" && attentionCount > rows.length
                            ? ` of ${attentionCount}`
                            : ""}
                        </span>
                      </div>
                    ),
                  }
                : undefined
            }
            empty={
              <EmptyState
                headingLevel={2}
                icon={Inbox}
                title={empty.title}
                description={empty.description}
              />
            }
              />
              </RowNavigator>
            </div>
          </SelectionProvider>
        ) : (
          <PanelError
            failure={await logPageFailure(leads.error, {
              tenantId: tenant.id,
              module: "leads",
            })}
          />
        )}

        {leads.ok ? (
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted">
            <p>
              {leads.data.total === 0
                ? "No leads"
                : `Showing ${(page - 1) * PAGE_SIZE + 1} to ${Math.min(page * PAGE_SIZE, leads.data.total)} of ${leads.data.total}`}
            </p>
            <Pagination page={page} pages={pageCount} href={pageHref} label="Lead pages" />
          </div>
        ) : null}
      </div>
    </>
  );
}
