import { RepairOwnerButton } from "@/components/admin/clients/RepairOwnerButton";
import { FactList } from "@/components/shared/FactList";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import type { Tenant } from "@/lib/db/types";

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
  tenantId,
  hasOwner,
  modulesOn,
  modulesTotal,
}: {
  tenant: Tenant;
  tenantId: string;
  hasOwner: boolean;
  modulesOn: number;
  modulesTotal: number;
}) {
  const rows: Array<[string, React.ReactNode]> = [
    [
      "A2P registration",
      (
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
    ],
    ["Modules on", `${modulesOn} of ${modulesTotal}`],
    ["Slug", <code className="font-mono text-xs text-ink">{tenant.slug}</code>],
  ];

  return (
    <Card>
      <CardHeader
        title="Account"
        info={
          <InfoPopover
            title="Account"
            label="account"
            body="How this client's account is set up: the A2P registration for texting, the modules they have on, and the slug, which is the client's address in the platform."
          />
        }
      />
      <CardBody>
        <FactList rows={rows} />
        {tenant.status === "active" && !hasOwner ? (
          <div className="border-t border-hairline pt-3">
            <p className="text-xs text-muted">This client has no owner account yet.</p>
            <div className="mt-2">
              <RepairOwnerButton tenantId={tenantId} tenantName={tenant.business_name} />
            </div>
          </div>
        ) : null}
      </CardBody>
    </Card>
  );
}
