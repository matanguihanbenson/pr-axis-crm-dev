"use server";

import { revalidatePath } from "next/cache";
import { requireAdminContext } from "@/lib/auth/admin-context";
import { recordAuditOrThrow } from "@/lib/db/audit";
import { setSystemSetting } from "@/lib/db/systemSettings";
import { AppError } from "@/lib/errors";
import { PAYMENT_METHOD_KEYS } from "@/lib/payments/methods";
import type { PaymentProviderId } from "@/lib/payments/types";

export type SavePaymentMethodResult = {
  enabled: boolean;
  error: string | null;
};

/**
 * Turn one payment method on or off. Only a platform admin reaches this: the
 * admin session check runs first, and setSystemSetting checks the praxis_admin
 * role again before writing. The client pay screen reads the same setting at
 * runtime.
 */
export async function setPaymentMethodEnabled(
  id: PaymentProviderId,
  enabled: boolean,
): Promise<SavePaymentMethodResult> {
  try {
    const context = await requireAdminContext();
    if (id !== "paymongo" && id !== "polar") {
      return { enabled: !enabled, error: "That payment method was not found." };
    }

    const key = PAYMENT_METHOD_KEYS[id];
    await setSystemSetting(key, enabled ? "true" : "false", context.session.userId);

    await recordAuditOrThrow({
      actorId: context.session.userId,
      actorRole: context.session.profile.role,
      action: "payment_method_changed",
      targetType: "system_setting",
      detail: { key, method: id, enabled },
    });

    revalidatePath("/admin/system");
    revalidatePath("/settings/plan");
    return { enabled, error: null };
  } catch (cause) {
    return {
      enabled: !enabled,
      error:
        cause instanceof AppError
          ? cause.message
          : "The payment method was not saved.",
    };
  }
}
