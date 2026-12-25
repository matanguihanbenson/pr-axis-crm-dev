import { ShieldCheck } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { clientRoleSummaries } from "@/lib/auth/roles";

/** One short line per client role, generated from the roles file. */
export function TeamRolesCard() {
  const roles = clientRoleSummaries();
  return (
    <Card>
      <CardHeader
        title="What each role can see and do"
        description="The two roles on a business team."
        icon={<ShieldCheck className="size-4" aria-hidden />}
      />
      <CardBody flush>
        <dl className="divide-y divide-hairline border-t border-hairline">
          {roles.map((role) => (
            <div key={role.role} className="px-4 py-3">
              <dt className="text-xs font-medium text-ink">{role.label}</dt>
              <dd className="mt-1 max-w-prose text-xs text-muted">{role.line}</dd>
              {role.moneyLine ? (
                <dd className="mt-1 max-w-prose text-xs text-muted">{role.moneyLine}</dd>
              ) : null}
            </div>
          ))}
        </dl>
      </CardBody>
    </Card>
  );
}
