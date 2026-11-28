import { ScrollText } from "lucide-react";
import { DataTable, parseSort, type Column } from "@/components/shared/DataTable";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { listAudit } from "@/lib/db/audit";
import type { AuditEntry } from "@/lib/db/types";
import { getServerSupabase } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils/format";

type Params = {
  action?: string;
  tenant?: string;
  sort?: string;
  dir?: string;
};

export async function AuditLogPanel({ params }: { params: Params }) {
  const supabase = await getServerSupabase();
  if (!supabase) return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} showCode />;

  const audit = await listAudit(supabase, {
    action: params.action?.trim() || undefined,
    tenantId: params.tenant?.trim() || undefined,
  });

  if (!audit.ok) return <ErrorBox error={audit.error} showCode />;

  const columns: Column<AuditEntry>[] = [
    {
      key: "when",
      header: "When",
      sortValue: (row) => row.created_at,
      render: (row) => <span className="text-muted">{formatDateTime(row.created_at)}</span>,
    },
    {
      key: "action",
      header: "Action",
      sortValue: (row) => row.action,
      render: (row) => <span className="font-mono text-[11px] text-ink">{row.action}</span>,
    },
    { key: "role", header: "Role", render: (row) => <span className="text-muted">{row.actor_role}</span> },
    {
      key: "target",
      header: "Target",
      render: (row) => <span className="text-muted">{row.target_type ?? "None"}</span>,
    },
  ];

  return (
    <>
      <div className="mb-4 flex items-center gap-2">
        <h2 className="text-lg font-medium text-ink">Audit log</h2>
        <InfoPopover
          title="Audit log"
          label="Audit log"
          body="Every admin action, who did it, when, and which tenant. Use it to check what changed and when."
        />
      </div>

      <form method="get" className="mb-4 flex flex-wrap items-end gap-3">
        <input type="hidden" name="tab" value="audit-log" />
        <label className="space-y-1">
          <span className="text-xs text-muted">Action</span>
          <input
            name="action"
            defaultValue={params.action ?? ""}
            placeholder="module.enabled"
            className="h-10 rounded-control border border-hairline bg-bg px-3 text-sm text-ink"
          />
        </label>
        <label className="space-y-1">
          <span className="text-xs text-muted">Tenant id</span>
          <input
            name="tenant"
            defaultValue={params.tenant ?? ""}
            placeholder="uuid"
            className="h-10 w-64 rounded-control border border-hairline bg-bg px-3 font-mono text-xs text-ink"
          />
        </label>
        <button
          type="submit"
          className="h-10 rounded-control border border-hairline bg-raised px-4 text-sm text-ink"
        >
          Filter
        </button>
      </form>

      <DataTable
        columns={columns}
        rows={audit.data}
        getRowKey={(row) => row.id}
        sort={parseSort(params, { key: "when", direction: "desc" })}
        sortBasePath="/admin/system"
        sortParams={{ ...params, tab: "audit-log" }}
        empty={
          <EmptyState
            icon={ScrollText}
            title="No admin actions yet"
            description="Creating a tenant, changing a module, or opening a client's account writes an entry here."
          />
        }
      />
    </>
  );
}
