import type { Metadata } from "next";
import Link from "next/link";
import { ArchiveRestore, Users } from "lucide-react";
import { ContactCreatePanel } from "@/components/client/ContactCreatePanel";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody } from "@/components/ui/Card";
import { DataTable, parseSort, type Column } from "@/components/shared/DataTable";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession } from "@/lib/auth/session";
import { countContacts, listContacts } from "@/lib/db/contacts";
import { listStages } from "@/lib/db/pipeline";
import type { Contact, LeadSource } from "@/lib/db/types";
import { getServerSupabase } from "@/lib/supabase/server";
import { formatRelative, sourceLabel, titleCase } from "@/lib/utils/format";
import { info as coreInfo } from "@/features/core_crm/info";

export const metadata: Metadata = { title: "Contacts" };

type SearchParams = {
  q?: string;
  stage?: string;
  source?: string;
  deleted?: string;
  sort?: string;
  dir?: string;
  page?: string;
};

const PAGE_SIZE = 50;

export default async function ContactsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const session = await getClientSession();
  if (!session.ok) return <ErrorBox error={session.error} />;

  const { tenant, role } = session.data;
  await requireFeatureEnabled(tenant.id, "core_crm", "contacts");
  const supabase = await getServerSupabase();
  if (!supabase) {
    return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} showCode={role === "praxis_admin"} />;
  }

  const params = await searchParams;
  const tenantId = tenant.id;
  const showDeleted = params.deleted === "1";
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const filters = {
    search: params.q,
    stage: params.stage,
    source: params.source as LeadSource | undefined,
    includeDeleted: showDeleted,
  };

  const [contacts, total, stages] = await Promise.all([
    listContacts(supabase, tenantId, {
      ...filters,
      limit: PAGE_SIZE,
      offset: (page - 1) * PAGE_SIZE,
    }),
    countContacts(supabase, tenantId, filters),
    listStages(supabase, tenantId),
  ]);

  if (!contacts.ok) return <ErrorBox error={contacts.error} />;
  if (!total.ok) return <ErrorBox error={total.error} />;
  if (!stages.ok) return <ErrorBox error={stages.error} />;

  const pageCount = Math.max(1, Math.ceil(total.data / PAGE_SIZE));
  const pageHref = (target: number) => {
    const query = new URLSearchParams();
    for (const [name, value] of Object.entries(params)) {
      if (name === "page" || value === undefined) continue;
      if (Array.isArray(value)) {
        for (const entry of value) query.append(name, entry);
      } else {
        query.set(name, value);
      }
    }
    if (target > 1) query.set("page", String(target));
    const text = query.toString();
    return text ? `/contacts?${text}` : "/contacts";
  };

  const columns: Column<Contact>[] = [
    {
      key: "name",
      header: "Name",
      sortValue: (row) => row.name.toLowerCase(),
      render: (row) => (
        <Link
          href={`/contacts/${row.id}`}
          className="font-medium text-ink underline-offset-2 hover:underline"
        >
          {row.name}
          {row.deleted_at ? (
            <span className="ml-2 align-middle">
              <Badge tone="warn">Deleted</Badge>
            </span>
          ) : null}
        </Link>
      ),
    },
    {
      key: "phone",
      header: "Phone",
      render: (row) => <span className="text-muted">{row.phone ?? "None"}</span>,
    },
    {
      key: "stage",
      header: "Stage",
      sortValue: (row) => row.stage,
      render: (row) => <span className="text-muted">{row.stage}</span>,
    },
    {
      key: "source",
      header: "Source",
      sortValue: (row) => row.source,
      render: (row) => <span className="text-muted">{sourceLabel(row.source)}</span>,
    },
    {
      key: "activity",
      header: "Last activity",
      sortValue: (row) => row.last_activity_at ?? "",
      render: (row) => (
        <span className="text-muted">{formatRelative(row.last_activity_at)}</span>
      ),
    },
  ];

  const activeStageNames = stages.data.map((stage) => stage.name);

  return (
    <>
      <PageHeader
        title="Contacts"
        description="Everyone who has ever reached out, with the full history in one place."
        info={<InfoPopover title={coreInfo.title} label="Contacts" body={coreInfo.body} />}
      />

      <Card className="mb-4">
        <CardBody className="p-4">
          <form className="flex flex-wrap items-end gap-3" method="get">
            <label className="min-w-40 flex-1 space-y-1">
              <span className="text-xs text-muted">Search</span>
              <input
                name="q"
                defaultValue={params.q ?? ""}
                placeholder="Name, phone, or email"
                className="h-10 w-full rounded-control border border-hairline bg-bg px-3 text-sm text-ink placeholder:text-muted/70 focus:border-accent/60 focus:outline-none"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs text-muted">Stage</span>
              <select
                name="stage"
                defaultValue={params.stage ?? ""}
                className="h-10 rounded-control border border-hairline bg-bg px-3 text-sm text-ink"
              >
                <option value="">All stages</option>
                {activeStageNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-xs text-muted">Source</span>
              <select
                name="source"
                defaultValue={params.source ?? ""}
                className="h-10 rounded-control border border-hairline bg-bg px-3 text-sm text-ink"
              >
                <option value="">All sources</option>
                {["form", "webchat", "missed_call", "email", "manual", "import"].map((source) => (
                  <option key={source} value={source}>
                    {sourceLabel(source)}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex h-10 items-center gap-2 text-xs text-muted">
              <input
                type="checkbox"
                name="deleted"
                value="1"
                defaultChecked={showDeleted}
                className="h-4 w-4 rounded border-hairline bg-bg"
              />
              Show deleted
            </label>
            <button
              type="submit"
              className="h-10 rounded-control border border-hairline bg-raised px-4 text-sm text-ink hover:bg-raised/70"
            >
              Filter
            </button>
          </form>
        </CardBody>
      </Card>

      <div className="mb-4">
        <ContactCreatePanel stages={stages.data} />
      </div>

      <DataTable
        columns={columns}
        rows={contacts.data}
        getRowKey={(row) => row.id}
        sort={parseSort(params, { key: "activity", direction: "desc" })}
        sortBasePath="/contacts"
        sortParams={params}
        empty={
          <EmptyState
            icon={showDeleted ? ArchiveRestore : Users}
            title={showDeleted ? "No deleted contacts" : "No contacts yet"}
            description={
              showDeleted
                ? "Deleted contacts stay here for 30 days and can be restored from their record."
                : "Add the first person you talked to today, or wait for an inquiry to arrive from your form or booking page."
            }
          />
        }
      />

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-muted">
        <p>
          {total.data === 0
            ? "No contacts"
            : `Showing ${(page - 1) * PAGE_SIZE + 1}–${Math.min(page * PAGE_SIZE, total.data)} of ${total.data}`}
        </p>
        {pageCount > 1 ? (
          <div className="flex items-center gap-2">
            {page > 1 ? (
              <Link
                href={pageHref(page - 1)}
                className="rounded-control border border-hairline px-3 py-1.5 text-ink hover:bg-raised"
              >
                Previous
              </Link>
            ) : (
              <span className="rounded-control border border-hairline px-3 py-1.5 opacity-50">
                Previous
              </span>
            )}
            <span className="tabular-nums">
              Page {page} of {pageCount}
            </span>
            {page < pageCount ? (
              <Link
                href={pageHref(page + 1)}
                className="rounded-control border border-hairline px-3 py-1.5 text-ink hover:bg-raised"
              >
                Next
              </Link>
            ) : (
              <span className="rounded-control border border-hairline px-3 py-1.5 opacity-50">
                Next
              </span>
            )}
          </div>
        ) : null}
      </div>

      {showDeleted && contacts.data.length > 0 ? (
        <p className="mt-3 text-xs text-muted">
          Open a deleted contact to restore it. Deleted contacts keep their history.
        </p>
      ) : null}
    </>
  );
}
