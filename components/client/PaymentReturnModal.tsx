"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Modal } from "@/components/shared/Modal";
import { Button } from "@/components/ui/Button";
import type { TenantPlan } from "@/lib/db/types";
import type { PaymentOrder } from "@/lib/payments/types";
import { PAYMENT_COPY } from "@/lib/payments/words";
import { PLAN_LABEL } from "@/lib/plans";

function paidMessage(order: PaymentOrder): string {
  const email = order.customerEmail?.trim() || null;
  if (order.kind === "slot") return PAYMENT_COPY.returnPaidSlot(email);
  if (order.kind === "module_purchase") return PAYMENT_COPY.returnPaidModule(email);
  const label =
    order.plan && order.plan in PLAN_LABEL
      ? PLAN_LABEL[order.plan as TenantPlan]
      : "your new plan";
  return PAYMENT_COPY.returnPaidPlan(label, email);
}

/**
 * The modal shown after the customer returns from hosted checkout. It reads
 * only the server-confirmed order passed by the return page: success appears
 * only when the signed webhook has marked the order paid.
 */
export function PaymentReturnModal({ order }: { order: PaymentOrder | null }) {
  const router = useRouter();
  const [checking, startTransition] = useTransition();

  const title =
    order?.status === "paid"
      ? PAYMENT_COPY.returnPaidTitle
      : order?.status === "failed"
        ? PAYMENT_COPY.returnFailedTitle
        : order
          ? PAYMENT_COPY.returnPendingTitle
          : PAYMENT_COPY.returnMissingTitle;

  const body =
    order?.status === "paid"
      ? paidMessage(order)
      : order?.status === "failed"
        ? PAYMENT_COPY.returnFailedBody
        : order
          ? PAYMENT_COPY.returnPendingBody
          : PAYMENT_COPY.returnMissingBody;

  const checkingAgain = order?.status === "pending" && checking;

  return (
    <Modal
      open
      onClose={() => router.push("/settings/plan")}
      title={title}
      description="Payment status"
      width="30rem"
      purpose="info"
      footer={
        <>
          <Button variant="secondary" onClick={() => router.push("/settings/plan")}>
            {PAYMENT_COPY.back}
          </Button>
          {order?.status === "pending" ? (
            <Button
              variant="primary"
              onClick={() => startTransition(() => router.refresh())}
              disabled={checking}
              isLoading={checking}
            >
              {checking ? PAYMENT_COPY.checking : PAYMENT_COPY.checkAgain}
            </Button>
          ) : null}
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-ink" role="status">
          {body}
        </p>
        {order?.status === "paid" && order.reference ? (
          <p className="text-xs tabular-nums text-muted">
            {PAYMENT_COPY.returnReference(order.reference)}
          </p>
        ) : null}
        {checkingAgain ? (
          <p className="flex items-center gap-2 text-xs text-muted">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            {PAYMENT_COPY.checking}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

export function PaymentReturnLoading() {
  return (
    <Modal
      open
      onClose={() => undefined}
      title={PAYMENT_COPY.checking}
      description="Payment status"
      width="30rem"
      purpose="info"
    >
      <p className="flex items-center gap-2 text-sm text-muted" role="status">
        <Loader2 className="size-4 animate-spin" aria-hidden />
        {PAYMENT_COPY.returnPendingBody}
      </p>
    </Modal>
  );
}
