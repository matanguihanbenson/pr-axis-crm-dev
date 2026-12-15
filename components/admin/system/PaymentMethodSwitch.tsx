"use client";

import { setPaymentMethodEnabled } from "@/app/(admin)/admin/system/payment-actions";
import { OptimisticSwitch } from "@/components/shared/OptimisticSwitch";
import { TOAST_COPY } from "@/lib/toast";
import type { PaymentProviderId } from "@/lib/payments/types";

export function PaymentMethodSwitch({
  id,
  label,
  enabled,
}: {
  id: PaymentProviderId;
  label: string;
  enabled: boolean;
}) {
  return (
    <OptimisticSwitch
      label={`${label} payments`}
      value={enabled}
      save={(next) => setPaymentMethodEnabled(id, next)}
      successToast={(next) =>
        next ? TOAST_COPY.paymentMethodOn(label) : TOAST_COPY.paymentMethodOff(label)
      }
    />
  );
}
