"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  previewPlanChangeAction,
  schedulePlanChangeAction,
  startPaymentAction,
} from "@/app/(client)/settings/plan/actions";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Button } from "@/components/ui/Button";
import { PaymentGraceBanner } from "@/components/client/PaymentGraceBanner";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import type { PaymentPlanChangePreview } from "@/lib/payments/plan-change";
import type { PaymentOption, PaymentPlanView, PaymentScreenModel } from "@/lib/payments/words";
import { PAYMENT_COPY } from "@/lib/payments/words";

type PaymentRequest = { kind: "plan_upgrade"; plan: string } | { kind: "slot" };

type ConfirmState = {
  key: string;
  plan: PaymentPlanView;
  provider: PaymentOption["provider"];
  preview: PaymentPlanChangePreview;
};

export function PlanPaymentPanel({ model }: { model: PaymentScreenModel }) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);

  async function startSlot(key: string, provider: PaymentOption["provider"]) {
    if (pending) return;
    setError(null);
    setNotice(null);
    // Open the new tab while the click is still a user gesture, so the
    // Settings Plan screen keeps its state while the customer pays.
    const payTab = window.open("", "_blank");
    if (!payTab) {
      setError(PAYMENT_COPY.popupBlocked);
      return;
    }
    setPending(key);
    try {
      const result = await startPaymentAction({ kind: "slot", provider });
      if (result.error || !result.checkoutUrl) {
        payTab.close();
        setError(result.error ?? PAYMENT_COPY.startFailed);
        return;
      }
      payTab.location.href = result.checkoutUrl;
    } catch {
      payTab.close();
      setError(PAYMENT_COPY.startFailed);
    } finally {
      setPending(null);
    }
  }

  async function openPlanConfirm(
    key: string,
    plan: PaymentPlanView,
    provider: PaymentOption["provider"],
  ) {
    if (pending) return;
    setError(null);
    setNotice(null);
    setPending(key);
    try {
      const result = await previewPlanChangeAction({ plan: plan.value, provider });
      if (result.error || !result.preview) {
        setError(result.error ?? PAYMENT_COPY.notChange);
        return;
      }
      setConfirm({ key, plan, provider, preview: result.preview });
    } catch {
      setError(PAYMENT_COPY.notChange);
    } finally {
      setPending(null);
    }
  }

  async function confirmPlanChange() {
    if (!confirm) return;
    setError(null);
    if (confirm.preview.direction === "up") {
      const payTab = window.open("", "_blank");
      if (!payTab) {
        setError(PAYMENT_COPY.popupBlocked);
        return;
      }
      setPending(confirm.key);
      try {
        const result = await startPaymentAction({
          kind: "plan_upgrade",
          plan: confirm.plan.value,
          provider: confirm.provider,
        });
        if (result.error || !result.checkoutUrl) {
          payTab.close();
          setError(result.error ?? PAYMENT_COPY.startFailed);
          return;
        }
        payTab.location.href = result.checkoutUrl;
      } catch {
        payTab.close();
        setError(PAYMENT_COPY.startFailed);
      } finally {
        setPending(null);
      }
      return;
    }

    setPending(confirm.key);
    try {
      const result = await schedulePlanChangeAction({
        plan: confirm.plan.value,
        provider: confirm.provider,
      });
      if (result.error) {
        setError(result.error);
        return;
      }
      setNotice(
        `Move to ${confirm.preview.targetLabel} scheduled for ${confirm.preview.periodEndWords}.`,
      );
      router.refresh();
    } catch {
      setError(PAYMENT_COPY.planChangeFailed);
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="space-y-4">
      <PaymentGraceBanner banner={model.graceBanner} />

      <Card>
        <CardHeader title="Current plan" description={model.currentPlanLabel} />
        {model.scheduledChange ? (
          <CardBody className="border-t border-hairline pt-4">
            <p className="text-xs text-muted">
              Scheduled: {model.scheduledChange.planLabel} starts on{" "}
              {model.scheduledChange.dateLabel}.
            </p>
          </CardBody>
        ) : null}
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

      {notice ? (
        <p
          role="status"
          className="rounded-control border border-hairline bg-raised p-3 text-sm text-ink"
        >
          {notice}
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
                          onClick={() => openPlanConfirm(key, plan, option.provider)}
                          disabled={pending !== null}
                          isLoading={pending === key}
                        >
                          {pending === key ? "Opening checkout" : option.label}
                        </Button>
                      );
                    })}
                  </div>
                ) : null}
                {!plan.isCurrent && plan.canSchedule ? (
                  <div className="flex flex-wrap gap-2">
                    {model.methods
                      .filter((method) => method.available)
                      .map((method) => {
                        const key = `schedule:${plan.value}:${method.id}`;
                        return (
                          <Button
                            key={key}
                            variant="secondary"
                            onClick={() => openPlanConfirm(key, plan, method.id)}
                            disabled={pending !== null}
                            isLoading={pending === key}
                          >
                            {plan.scheduleLabel ?? `Move to ${plan.label}`}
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
                      onClick={() => startSlot(key, option.provider)}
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

      <ConfirmDialog
        open={confirm !== null}
        title={
          confirm
            ? confirm.preview.direction === "up"
              ? `Move to ${confirm.preview.targetLabel} today`
              : `Move to ${confirm.preview.targetLabel} at period end`
            : ""
        }
        description={confirm?.preview.confirmation ?? ""}
        confirmLabel={
          confirm?.preview.direction === "up" ? "Continue to payment" : "Confirm plan change"
        }
        destructive={false}
        onConfirm={confirmPlanChange}
        onClose={() => setConfirm(null)}
      />
    </div>
  );
}
