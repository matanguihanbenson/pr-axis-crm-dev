"use client";

import { useState } from "react";
import { startPaymentAction } from "@/app/(client)/settings/plan/actions";
import { Button } from "@/components/ui/Button";
import { PaymentGraceBanner } from "@/components/client/PaymentGraceBanner";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import type { PaymentOption, PaymentScreenModel } from "@/lib/payments/words";
import { PAYMENT_COPY } from "@/lib/payments/words";

type PaymentRequest = { kind: "plan_upgrade"; plan: string } | { kind: "slot" };

export function PlanPaymentPanel({ model }: { model: PaymentScreenModel }) {
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function start(key: string, request: PaymentRequest, provider: PaymentOption["provider"]) {
    if (pending) return;
    setError(null);
    setPending(key);
    try {
      const result = await startPaymentAction({ ...request, provider });
      if (result.error || !result.checkoutUrl) {
        setError(result.error ?? PAYMENT_COPY.startFailed);
        return;
      }
      window.location.assign(result.checkoutUrl);
    } catch {
      setError(PAYMENT_COPY.startFailed);
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="space-y-4">
      <PaymentGraceBanner banner={model.graceBanner} />

      <Card>
        <CardHeader title="Current plan" description={model.currentPlanLabel} />
      </Card>

      {model.setupLine ? (
        <p
          role="status"
          className="rounded-control border border-hairline bg-raised p-3 text-sm text-ink"
        >
          {model.setupLine}
        </p>
      ) : null}

      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}

      <section aria-label="Plans" className="space-y-2">
        <h2 className="text-sm font-semibold text-ink">Plans</h2>
        <div className="grid gap-4 md:grid-cols-2">
          {model.plans.map((plan) => (
            <Card key={plan.value}>
              <CardHeader title={plan.label} description={plan.audience} />
              <CardBody className="space-y-3 border-t border-hairline pt-4">
                {plan.isFree ? (
                  <p className="text-sm text-ink">{plan.priceUsd}</p>
                ) : (
                  <div className="flex flex-wrap gap-x-4 gap-y-1">
                    {model.showUsd ? <p className="text-sm text-ink">{plan.priceUsd}</p> : null}
                    {model.showPhp ? <p className="text-sm text-muted">{plan.pricePhp}</p> : null}
                  </div>
                )}
                <p className="text-xs text-muted">{plan.limitLine}</p>
                {plan.isCurrent ? (
                  <p className="text-xs text-muted">You are on this plan.</p>
                ) : null}
                {!plan.isCurrent && plan.missingLine ? (
                  <p className="text-xs text-muted">{plan.missingLine}</p>
                ) : null}
                {!plan.isCurrent && plan.purchaseOptions.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {plan.purchaseOptions.map((option) => {
                      const key = `${plan.value}:${option.provider}`;
                      return (
                        <Button
                          key={key}
                          variant="primary"
                          onClick={() =>
                            start(
                              key,
                              { kind: "plan_upgrade", plan: plan.value },
                              option.provider,
                            )
                          }
                          disabled={pending !== null}
                          isLoading={pending === key}
                        >
                          {pending === key ? "Opening checkout" : option.label}
                        </Button>
                      );
                    })}
                  </div>
                ) : null}
              </CardBody>
            </Card>
          ))}
        </div>
        <p className="text-xs text-muted">{model.upgradeRule}</p>
      </section>

      <section aria-label="Extra business slot" className="space-y-2">
        <h2 className="text-sm font-semibold text-ink">Extra business slot</h2>
        <Card>
          <CardHeader title="Add another business" description={PAYMENT_COPY.slotKept} />
          <CardBody className="space-y-3 border-t border-hairline pt-4">
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {model.showUsd ? <p className="text-sm text-ink">{model.slot.onceUsd}</p> : null}
              {model.showPhp ? <p className="text-sm text-muted">{model.slot.oncePhp}</p> : null}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {model.showUsd ? <p className="text-sm text-ink">{model.slot.monthlyUsd}</p> : null}
              {model.showPhp ? <p className="text-sm text-muted">{model.slot.monthlyPhp}</p> : null}
            </div>
            {model.slot.missingLine ? (
              <p className="text-xs text-muted">{model.slot.missingLine}</p>
            ) : null}
            {model.slot.purchaseOptions.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {model.slot.purchaseOptions.map((option) => {
                  const key = `slot:${option.provider}`;
                  return (
                    <Button
                      key={key}
                      variant="primary"
                      onClick={() => start(key, { kind: "slot" }, option.provider)}
                      disabled={pending !== null}
                      isLoading={pending === key}
                    >
                      {pending === key ? "Opening checkout" : option.label}
                    </Button>
                  );
                })}
              </div>
            ) : null}
          </CardBody>
        </Card>
      </section>
    </div>
  );
}
