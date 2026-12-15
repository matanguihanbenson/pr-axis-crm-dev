import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { PLANS } from "@/lib/plans";
import { listPaymentGraceAccounts, type PaymentGraceAccount } from "@/lib/db/payments";
import { formatDate } from "@/lib/utils/format";
import { getAdminSupabase } from "@/lib/supabase/admin";

function planLabel(plan: string | null): string {
  return PLANS.find((row) => row.value === plan)?.label ?? "Starter";
}

function outcomeLine(account: PaymentGraceAccount): string {
  if (account.state === "dropped") {
    return `Now on Starter since ${account.graceEndsAt ? formatDate(account.graceEndsAt) : "the grace end"}. Restores to ${planLabel(account.restorePlan)} when payment succeeds.`;
  }
  const end = account.graceEndsAt ? formatDate(account.graceEndsAt) : "the grace end";
  const left = Math.max(0, Math.ceil((new Date(account.graceEndsAt ?? "").getTime() - Date.now()) / 86_400_000));
  return `Drops to Starter on ${end} (${left} ${left === 1 ? "day" : "days"} left) unless payment succeeds.`;
}

/** Plain admin list of accounts inside payment grace, with the date and outcome. */
export async function PaymentGraceList() {
  const admin = getAdminSupabase();
  const listed = admin
    ? await listPaymentGraceAccounts(admin)
    : { ok: false as const, error: null };
  const accounts = listed.ok ? listed.data : [];

  return (
    <div className="mt-6">
      <div className="mb-4">
        <h2 className="text-lg font-medium text-ink">Failed payment grace</h2>
        <p className="mt-1 max-w-prose text-xs text-muted">
          Accounts whose subscription payment failed keep their plan for 7 days, then drop to Starter until a later payment succeeds.
        </p>
      </div>
      <Card>
        <CardHeader
          title="Accounts in grace"
          description="The failure date, the drop date, and the plan that comes back when payment succeeds."
        />
        <CardBody className="border-t border-hairline p-0">
          {accounts.length === 0 ? (
            <p className="px-4 py-3 text-sm text-muted">No accounts are in a failed-payment grace period.</p>
          ) : (
            <ul className="divide-y divide-hairline">
              {accounts.map((account) => (
                <li key={account.tenantId} className="px-4 py-3">
                  <p className="text-sm font-medium text-ink">{account.businessName}</p>
                  <p className="mt-0.5 text-xs text-muted">
                    Failed {account.failedAt ? formatDate(account.failedAt) : "date unknown"} · {outcomeLine(account)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
