import { InfoPopover } from "@/components/shared/InfoPopover";
import { StatusDot } from "@/components/shared/StatusDot";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import type { Tenant } from "@/lib/db/types";
import type { TenantHealthState } from "@/lib/health/status";
import { formatDateTime, formatRelative } from "@/lib/utils/format";

const A2P_TONE = {
  approved: "ok",
  pending: "warn",
  rejected: "danger",
  not_required: "neutral",
} as const;

const A2P_LABEL = {
  approved: "Approved",
  pending: "Pending",
  rejected: "Rejected",
  not_required: "Not required",
} as const;

export function TenantStatusCard({
  tenant,
  health,
  modulesOn,
  modulesTotal,
}: {
  tenant: Tenant;
  health: { state: TenantHealthState; lastHeartbeat: string | null };
  modulesOn: number;
  modulesTotal: number;
}) {
  const rows: Array<{ label: string; value: React.ReactNode }> = [
    {
      label: "Health",
      value: <StatusDot state={health.state} />,
    },
    {
      label: "Last heartbeat",
      value: (
        <span
          className="text-sm text-ink"
          title={health.lastHeartbeat ? formatDateTime(health.lastHeartbeat) : undefined}
        >
          {health.lastHeartbeat ? formatRelative(health.lastHeartbeat) : "Never"}
        </span>
      ),
    },
    {
      label: "A2P registration",
      value: (
        <span className="inline-flex items-center gap-1.5">
          <Badge tone={A2P_TONE[tenant.a2p_status]}>{A2P_LABEL[tenant.a2p_status]}</Badge>
          <InfoPopover
            title="A2P registration"
            label="A2P registration"
            align="end"
            body="A2P is the US registration that lets this business send texts. Texts are paused until it is approved."
          />
        </span>
      ),
    },
    {
      label: "Modules on",
      value: (
        <span className="text-sm tabular-nums text-ink">
          {modulesOn} of {modulesTotal}
        </span>
      ),
    },
    {
      label: "Slug",
      value: <code className="font-mono text-xs text-ink">{tenant.slug}</code>,
    },
  ];

  return (
    <Card>
      <CardHeader
        title="Account"
        info={
          <InfoPopover
            title="Account"
            label="account"
            body="How this client's account is set up: their health, their A2P registration for texting, and the modules they have on. The slug is the client's address in the platform."
          />
        }
      />
      <CardBody>
        <dl>
          {rows.map((row) => (
            <div
              key={row.label}
              className="flex items-center justify-between gap-3 border-b border-hairline py-2.5 last:border-0"
            >
              <dt className="text-xs text-muted">{row.label}</dt>
              <dd className="min-w-0 text-right">{row.value}</dd>
            </div>
          ))}
        </dl>
      </CardBody>
    </Card>
  );
}
