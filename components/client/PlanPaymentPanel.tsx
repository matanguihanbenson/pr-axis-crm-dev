"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import {
  cancelSubscriptionAction,
  changeSubscriptionAction,
  keepSubscriptionAction,
  previewPlanChangeAction,
  schedulePlanChangeAction,
  startPaymentAction,
  stayOnPlanAction,
} from "@/app/(client)/settings/plan/actions";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { PaymentGraceBanner } from "@/components/client/PaymentGraceBanner";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import type { PaymentPlanChangePreview } from "@/lib/payments/plan-change";
import type { PaymentOption, PaymentPlanView, PaymentScreenModel } from "@/lib/payments/words";
import { PAYMENT_COPY } from "@/lib/payments/words";
import { cn } from "@/lib/utils/cn";

type ConfirmState = {
  plan: PaymentPlanView;
  preview: PaymentPlanChangePreview;
};

export function PlanPaymentPanel({
  model,
  onRetryProvider,
}: {
  model: PaymentScreenModel;
  onRetryProvider?: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [keepOpen, setKeepOpen] = useState(false);
  const loadingToastId = useRef<string | undefined>(undefined);

  useEffect(() => {
    return () => {
      if (loadingToastId.current) toast.dismiss(loadingToastId.current);
    };
  }, [toast]);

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

  async function openPlanConfirm(plan: PaymentPlanView) {
    if (pending || !plan.changeProvider) return;
    setError(null);
    setNotice(null);
    setPending(plan.value);
    try {
      const result = await previewPlanChangeAction({
        plan: plan.value,
        provider: plan.changeProvider,
      });
      if (result.error || !result.preview) {
        setError(result.error ?? PAYMENT_COPY.notChange);
        return;
      }
      setConfirm({ plan, preview: result.preview });
    } catch {
      setError(PAYMENT_COPY.notChange);
    } finally {
      setPending(null);
    }
  }

  async function confirmPlanChange() {
    if (!confirm) return;
    const { plan, preview } = confirm;
    const provider = plan.changeProvider;
    if (!provider) return;
    setError(null);
    setNotice(null);

    if (preview.direction === "up") {
      setPending(plan.value);
      const loadingId = toast.show({
        type: "loading",
        title: PAYMENT_COPY.movingTo(preview.targetLabel),
        duration: null,
      });
      loadingToastId.current = loadingId;
      try {
        const result = await changeSubscriptionAction({
          plan: plan.value,
          provider,
        });
        if (result.error) {
          setError(result.error);
          toast.error(PAYMENT_COPY.planChangeNotSaved, result.error);
          return;
        }
        if (result.checkoutUrl) {
          setConfirm(null);
          window.location.assign(result.checkoutUrl);
          return;
        }
        const notice = result.notice ?? PAYMENT_COPY.planChangedTitle;
        setNotice(notice);
        toast.success(PAYMENT_COPY.planChangedTitle, notice);
        router.refresh();
      } catch {
        setError(PAYMENT_COPY.changeUnavailable);
        toast.error(PAYMENT_COPY.planChangeNotSaved, PAYMENT_COPY.changeUnavailable);
      } finally {
        if (loadingId) toast.dismiss(loadingId);
        if (loadingToastId.current === loadingId) loadingToastId.current = undefined;
        setPending(null);
      }
      return;
    }

    setPending(plan.value);
    const loadingId = toast.show({
      type: "loading",
      title: PAYMENT_COPY.movingTo(preview.targetLabel),
      duration: null,
    });
    loadingToastId.current = loadingId;
    try {
      const result = await schedulePlanChangeAction({
        plan: plan.value,
        provider,
      });
      if (result.error) {
        setError(result.error);
        toast.error(PAYMENT_COPY.planChangeNotSaved, result.error);
        return;
      }
      const scheduled = preview.periodEndWords
        ? PAYMENT_COPY.planChangeScheduled(preview.targetLabel, preview.periodEndWords)
        : PAYMENT_COPY.planChangeScheduledNoDate(preview.targetLabel);
      setNotice(scheduled);
      toast.success(PAYMENT_COPY.planChangeScheduledTitle, scheduled);
      router.refresh();
    } catch {
      setError(PAYMENT_COPY.planChangeFailed);
      toast.error(PAYMENT_COPY.planChangeNotSaved, PAYMENT_COPY.planChangeFailed);
    } finally {
      if (loadingId) toast.dismiss(loadingId);
      if (loadingToastId.current === loadingId) loadingToastId.current = undefined;
      setPending(null);
    }
  }

  async function stayOnPlan() {
    if (pending) return;
    setError(null);
    setNotice(null);
    setPending("stay");
    const loadingId = toast.show({
      type: "loading",
      title: PAYMENT_COPY.stayTitle,
      duration: null,
    });
    loadingToastId.current = loadingId;
    try {
      const result = await stayOnPlanAction({});
      if (result.error) {
        setError(result.error);
        toast.error(PAYMENT_COPY.planChangeNotSaved, result.error);
        return;
      }
      const notice = result.notice ?? PAYMENT_COPY.stayTitle;
      setNotice(notice);
      toast.success(PAYMENT_COPY.stayTitle, notice);
      router.refresh();
    } catch {
      setError(PAYMENT_COPY.changeUnavailable);
      toast.error(PAYMENT_COPY.planChangeNotSaved, PAYMENT_COPY.changeUnavailable);
    } finally {
      if (loadingId) toast.dismiss(loadingId);
      if (loadingToastId.current === loadingId) loadingToastId.current = undefined;
      setPending(null);
    }
  }

  async function keepSubscription() {
    if (pending) return;
    setError(null);
    setNotice(null);
    setPending("keep");
    try {
      const result = await keepSubscriptionAction({});
      if (result.error) {
        setError(result.error);
        toast.error(PAYMENT_COPY.keepNotSaved, result.error);
        return;
      }
      const notice = result.notice ?? PAYMENT_COPY.keepDoneTitle;
      setNotice(notice);
      toast.success(PAYMENT_COPY.keepDoneTitle, notice);
      router.refresh();
    } catch {
      setError(PAYMENT_COPY.changeUnavailable);
      toast.error(PAYMENT_COPY.keepNotSaved, PAYMENT_COPY.changeUnavailable);
    } finally {
      setPending(null);
    }
  }

  async function cancelSubscription() {
    if (pending) return;
    setError(null);
    setNotice(null);
    setPending("cancel");
    try {
      const result = await cancelSubscriptionAction({});
      if (result.error) {
        setError(result.error);
        toast.error(PAYMENT_COPY.cancelNotSaved, result.error);
        return;
      }
      const notice = result.notice ?? PAYMENT_COPY.cancelDoneTitle;
      setNotice(notice);
      toast.success(PAYMENT_COPY.cancelDoneTitle, notice);
      router.refresh();
    } catch {
      setError(PAYMENT_COPY.changeUnavailable);
      toast.error(PAYMENT_COPY.cancelNotSaved, PAYMENT_COPY.changeUnavailable);
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="space-y-4">
      <PaymentGraceBanner banner={model.graceBanner} />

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

      {model.state.visible ? (
        <section aria-label={PAYMENT_COPY.stateSectionTitle} className="space-y-2">
          <h2 className="text-sm font-semibold text-ink">{PAYMENT_COPY.stateSectionTitle}</h2>
          <Card>
            <CardHeader title={model.state.title} description={model.state.body} />
            {model.state.canKeep ? (
              <CardBody className="border-t border-hairline pt-4">
                <Button
                  variant="secondary"
                  disabled={pending !== null}
                  isLoading={pending === "keep"}
                  onClick={() => {
                    setError(null);
                    setNotice(null);
                    setKeepOpen(true);
                  }}
                >
                  {PAYMENT_COPY.keepButton}
                </Button>
              </CardBody>
            ) : null}
            {model.state.canStay ? (
              <CardBody className="border-t border-hairline pt-4">
                <Button
                  variant="secondary"
                  className="min-h-11"
                  disabled={pending !== null}
                  isLoading={pending === "stay"}
                  onClick={stayOnPlan}
                >
                  {PAYMENT_COPY.stayButton(model.currentPlanLabel)}
                </Button>
              </CardBody>
            ) : null}
          </Card>
        </section>
      ) : null}

      <section aria-label={PAYMENT_COPY.planSectionTitle} className="space-y-2">
        <h2 className="text-sm font-semibold text-ink">{PAYMENT_COPY.planSectionTitle}</h2>
        <div className="grid gap-4 pt-2 md:grid-cols-3 md:items-stretch">
          {model.plans.map((plan) => (
            <div
              key={plan.value}
              className={cn("h-full min-w-0", plan.isFeatured && "md:-translate-y-2")}
            >
              <Card
                className={cn(
                  "flex h-full flex-col",
                  plan.isFeatured && "plan-card-lifted",
                )}
              >
                <CardHeader
                  title={plan.label}
                  action={
                    plan.isCurrent ? (
                      <span className="rounded-full border border-accent px-2 py-0.5 text-xs font-medium text-accent">
                        {PAYMENT_COPY.currentPlan}
                      </span>
                    ) : undefined
                  }
                />
                <CardBody className="flex flex-1 flex-col gap-4 border-t border-hairline pt-4">
                  <div className="space-y-1">
                    <p className="text-lg leading-6 font-semibold text-ink">
                      {plan.priceUsdWithCurrency}
                    </p>
                    {!plan.isFree ? (
                      <p className="text-sm text-muted">{plan.pricePhpWithCurrency}</p>
                    ) : null}
                  </div>
                  <p className="text-sm text-muted">{plan.audience}</p>
                  <Button
                    variant={plan.isFeatured && !plan.isCurrent ? "primary" : "secondary"}
                    className="min-h-11 w-full"
                    disabled={plan.isCurrent || !plan.canChange || pending !== null}
                    isLoading={pending === plan.value}
                    onClick={() => openPlanConfirm(plan)}
                  >
                    {plan.buttonLabel}
                  </Button>
                  {plan.missingLine ? (
                    <p className="text-xs text-muted">{plan.missingLine}</p>
                  ) : null}
                  {plan.isCurrent && model.scheduledChange ? (
                    <p className="rounded-control border border-accent/40 bg-raised p-3 text-xs text-ink">
                      {PAYMENT_COPY.scheduledChange(
                        model.scheduledChange.planLabel,
                        model.scheduledChange.dateLabel,
                      )}
                    </p>
                  ) : null}
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-muted">
                      {PAYMENT_COPY.planIncludesTitle}
                    </p>
                    <ul className="space-y-1.5">
                      {plan.includes.map((line) => (
                        <li key={line} className="flex gap-2 text-sm text-ink">
                          <Check className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
                          <span className="min-w-0 wrap-anywhere">{line}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </CardBody>
              </Card>
            </div>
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

      {model.cancel.visible ? (
        <section aria-label={PAYMENT_COPY.cancelSectionTitle} className="space-y-2">
          <h2 className="text-sm font-semibold text-ink">{PAYMENT_COPY.cancelSectionTitle}</h2>
          <Card>
            <CardHeader
              title={PAYMENT_COPY.cancelSectionTitle}
              description={model.cancel.body}
            />
            <CardBody className="border-t border-hairline pt-4">
              {model.providerCheck.unknown && onRetryProvider ? (
                <Button
                  variant="secondary"
                  className="mb-3"
                  disabled={pending !== null}
                  onClick={onRetryProvider}
                >
                  {PAYMENT_COPY.checkProviderAgain}
                </Button>
              ) : null}
              <Button
                variant="secondary"
                disabled={pending !== null || model.cancel.disabled}
                isLoading={pending === "cancel"}
                onClick={() => {
                  setError(null);
                  setNotice(null);
                  setCancelOpen(true);
                }}
              >
                {PAYMENT_COPY.cancelButton}
              </Button>
            </CardBody>
          </Card>
        </section>
      ) : null}

      <ConfirmDialog
        open={confirm !== null}
        title={
          confirm
            ? confirm.preview.direction === "up"
              ? `Move to ${confirm.preview.targetLabel} now`
              : `Move to ${confirm.preview.targetLabel} at period end`
            : ""
        }
        description={confirm?.preview.confirmation ?? ""}
        confirmLabel={
          confirm?.preview.direction === "up" ? "Change plan now" : "Confirm plan change"
        }
        destructive={false}
        onConfirm={confirmPlanChange}
        onClose={() => setConfirm(null)}
      />

      <ConfirmDialog
        open={cancelOpen}
        title={PAYMENT_COPY.cancelTitle}
        description={model.cancel.body}
        confirmLabel={PAYMENT_COPY.cancelButton}
        destructive={false}
        onConfirm={cancelSubscription}
        onClose={() => setCancelOpen(false)}
      />

      <ConfirmDialog
        open={keepOpen}
        title={PAYMENT_COPY.keepTitle}
        description={PAYMENT_COPY.keepConfirm(
          model.currentPlanLabel,
          model.scheduledChange?.dateLabel ?? null,
        )}
        confirmLabel={PAYMENT_COPY.keepButton}
        destructive={false}
        onConfirm={keepSubscription}
        onClose={() => setKeepOpen(false)}
      />
    </div>
  );
}
