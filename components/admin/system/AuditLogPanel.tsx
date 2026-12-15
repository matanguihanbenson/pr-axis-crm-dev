import { ScrollText } from "lucide-react";
import { AdminPanelFailure } from "@/components/admin/AdminFailure";
import { DataTable, parseSort, type Column } from "@/components/shared/DataTable";
import { EmptyState } from "@/components/shared/EmptyState";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { RowActions } from "@/components/shared/RowActions";
import { LiveSearchField } from "@/components/shared/LiveSearchField";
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
  if (!supabase) return <AdminPanelFailure error={{ code: "CRM_CONFIG_MISSING" }} module="system" />;

  const audit = await listAudit(supabase, {
    action: params.action?.trim() || undefined,
    tenantId: params.tenant?.trim() || undefined,
  });

  if (!audit.ok) return <AdminPanelFailure error={audit.error} module="system" />;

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
      render: (row) => <span className="font-mono text-[0.6875rem] text-ink">{row.action}</span>,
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
      {/* The log sits in the same card frame as every other table screen, with
          its title in the card header and its filters in the card body. */}
      <Card className="mb-4">
        <CardHeader
          title="Audit log"
          description="Every admin action, who did it, when, and which tenant."
          action={
            <InfoPopover
              title="Audit log"
              label="Audit log"
              body="Every admin action, who did it, when, and which tenant. Use it to check what changed and when."
              align="end"
            />
          }
        />
        <CardBody className="flex flex-wrap items-end gap-3 border-t border-hairline pt-4">
          <LiveSearchField
            param="action"
            initial={params.action ?? ""}
            label="Action"
            placeholder="module.enabled"
            showLabel
            className="min-w-40 flex-1"
          />
          <LiveSearchField
            param="tenant"
            initial={params.tenant ?? ""}
            label="Tenant id"
            placeholder="uuid"
            showLabel
            className="w-64"
          />
        </CardBody>
      </Card>

      <DataTable
        columns={columns}
        rows={audit.data}
        getRowKey={(row) => row.id}
        actions={(row) => (
          <RowActions
            name={row.action}
            items={[
              row.tenant_id ? { label: "Open client", icon: "company", href: `/admin/clients/${row.tenant_id}` } : null,
              { label: "Copy action name", icon: "copy", copyText: row.action },
              row.target_id ? { label: "Copy target id", icon: "copy", copyText: row.target_id } : null,
            ]}
          />
        )}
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
