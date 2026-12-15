import Link from "next/link";
import { History } from "lucide-react";
import { EmptyState } from "@/components/shared/EmptyState";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { roleLabel } from "@/lib/auth/roles";
import { auditActionLabel } from "@/lib/clients/audit-label";
import type { AuditEntry } from "@/lib/db/types";
import { formatDateTime, formatRelative } from "@/lib/utils/format";

export function RecentActivityCard({
  tenantId,
  audit,
}: {
  tenantId: string;
  audit: Array<AuditEntry & { actor: string | null }>;
}) {
  return (
    <Card>
      <CardHeader
        title="Recent activity"
        info={
          <InfoPopover
            title="Recent activity"
            label="recent activity"
            body="The last changes to this client, newest first, with who made them. The full log is on the System tab."
          />
        }
        action={
          <Link
            href={`/admin/clients/${tenantId}/audit-log`}
            className="text-xs text-muted hover:text-ink"
          >
            View all
          </Link>
        }
      />
      <CardBody>
        {audit.length === 0 ? (
          <EmptyState compact icon={History} title="No activity yet." />
        ) : (
          <ul className="divide-y divide-hairline">
            {audit.map((entry) => (
              <li key={entry.id} className="py-2.5 first:pt-0 last:pb-0">
                <p className="text-sm text-ink">{auditActionLabel(entry)}</p>
                <p className="mt-0.5 text-[0.6875rem] text-muted">
                  {entry.actor ?? "pr-axis admin"} (
                  {roleLabel(entry.actor_role as Parameters<typeof roleLabel>[0])}){" "}
                  <span title={formatDateTime(entry.created_at)}>
                    {formatRelative(entry.created_at)}
                  </span>
                </p>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}
