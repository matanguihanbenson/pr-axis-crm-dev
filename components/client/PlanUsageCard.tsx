import { ChartColumn } from "lucide-react";
import { PlanLimitLine } from "@/components/shared/PlanLimitLine";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { buildPlanUsageModel } from "@/lib/plan-usage";
import type { PlanLimitState } from "@/lib/limits";
import type { PaymentCatalog } from "@/lib/payments/words";

export function PlanUsageCard({
  state,
  catalog,
}: {
  state: PlanLimitState | null;
  catalog: PaymentCatalog | null;
}) {
  if (!state) {
    return (
      <Card>
        <CardHeader
          title="What your plan includes"
          icon={<ChartColumn className="size-4" aria-hidden />}
        />
        <CardBody className="border-t border-hairline pt-4">
          <p role="status" className="text-xs text-muted">
            Your plan usage could not be read. Reload the page. If it still fails, contact
            pr-axis.
          </p>
        </CardBody>
      </Card>
    );
  }

  const model = buildPlanUsageModel(state, catalog);
  return (
    <Card>
      <CardHeader
        title="What your plan includes"
        description="What this plan allows and how much this business uses."
        icon={<ChartColumn className="size-4" aria-hidden />}
      />
      <CardBody flush>
        <div className="space-y-1 border-t border-hairline px-4 py-3">
          <p className="text-sm font-medium text-ink">{model.planName} plan</p>
          {model.nextPlan ? <p className="text-xs text-muted">{model.nextPlan}</p> : null}
        </div>
        <dl className="divide-y divide-hairline border-t border-hairline">
          {model.rows.map((row) => (
            <div key={row.key} className="px-4 py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                <dt className="text-xs font-medium text-ink">{row.label}</dt>
                <dd className="min-w-0 text-xs tabular-nums wrap-anywhere text-muted">
                  {row.value}
                </dd>
              </div>
              {row.line ? (
                <dd className="mt-2 min-w-0">
                  <PlanLimitLine line={row.line} />
                </dd>
              ) : null}
            </div>
          ))}
        </dl>
      </CardBody>
    </Card>
  );
}
