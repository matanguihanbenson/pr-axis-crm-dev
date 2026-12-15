import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { listModulePurchases, type ModulePurchaseRow } from "@/lib/db/module-store";
import { formatDate } from "@/lib/utils/format";

function moneyLine(row: ModulePurchaseRow): string {
  const amount = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: row.amountCents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(row.amountCents / 100);
  return row.currency === "USD" ? `$${amount}` : `${amount} ${row.currency}`;
}

/** Admin System -> Payments list of module entitlements. No contact or message content is read. */
export async function ModulePurchasesList() {
  const listed = await listModulePurchases();
  const rows = listed.ok ? listed.data : [];

  return (
    <div className="mt-6">
      <div className="mb-4">
        <h2 className="text-lg font-medium text-ink">Module purchases</h2>
        <p className="mt-1 max-w-prose text-xs text-muted">
          Who bought which module, when it was paid, and for how much. A bought module stays on the account after a downgrade.
        </p>
      </div>
      <Card>
        <CardHeader
          title="Bought modules"
          description="One row per account and module, with the paid date and amount."
        />
        <CardBody className="border-t border-hairline p-0">
          {rows.length === 0 ? (
            <p className="px-4 py-3 text-sm text-muted">No module purchases yet.</p>
          ) : (
            <ul className="divide-y divide-hairline">
              {rows.map((row, index) => (
                <li key={`${row.tenantId}:${row.moduleCode}:${index}`} className="px-4 py-3">
                  <p className="text-sm font-medium text-ink">
                    {row.businessName || "Unknown business"} · {row.moduleName}
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    {row.paidAt ? formatDate(row.paidAt) : "date unknown"} · {moneyLine(row)} ·{" "}
                    {row.billing === "month" ? "monthly" : "once"}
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
