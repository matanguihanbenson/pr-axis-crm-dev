"use client";

import { useCallback, useEffect, useState } from "react";
import { checkPlanProviderAction } from "@/app/(client)/settings/plan/actions";
import { paymentScreenModel, type PaymentScreenModelInput } from "@/lib/payments/words";
import { PlanPaymentPanel } from "./PlanPaymentPanel";

type ProviderAnswer = {
  provider: PaymentScreenModelInput["paidProvider"];
  periodEnd: string | null;
  pendingPlan: PaymentScreenModelInput["providerPendingPlan"];
  pendingAt: string | null;
  checked: boolean;
};

/**
 * The stored plan is in the page from the first byte. This fills in the live
 * provider answer after hydration; a slow, failed or missing answer only turns
 * the card into the honest retry line and never blanks the plan.
 */
export function PlanLiveCard({ input }: { input: PaymentScreenModelInput }) {
  const [answer, setAnswer] = useState<ProviderAnswer | null>(null);
  const [checking, setChecking] = useState(true);

  const check = useCallback(async () => {
    setChecking(true);
    try {
      const result = await checkPlanProviderAction();
      setAnswer(
        result
          ? result
          : {
              provider: input.paidProvider ?? null,
              periodEnd: input.periodEnd ?? null,
              pendingPlan: null,
              pendingAt: null,
              checked: false,
            },
      );
    } catch {
      setAnswer({
        provider: input.paidProvider ?? null,
        periodEnd: input.periodEnd ?? null,
        pendingPlan: null,
        pendingAt: null,
        checked: false,
      });
    } finally {
      setChecking(false);
    }
  }, [input.paidProvider, input.periodEnd]);

  useEffect(() => {
    void check();
  }, [check]);

  const model = paymentScreenModel({
    ...input,
    paidProvider: answer?.checked ? answer.provider : (answer?.provider ?? input.paidProvider),
    periodEnd: answer?.periodEnd ?? input.periodEnd,
    providerPendingPlan: answer?.pendingPlan ?? null,
    providerPendingAt: answer?.pendingAt ?? null,
    providerPending: checking,
    providerUnknown: answer !== null && !answer.checked,
  });

  return <PlanPaymentPanel model={model} onRetryProvider={() => void check()} />;
}
