import type { TenantPlan } from "@/lib/db/types";
import { PLAN_LABEL } from "@/lib/plans";
import { paymentMoneyWithCurrency } from "./plan-change";
import type { PaymentOrder, PaymentOrderStatus } from "./types";

export const BILLING_HISTORY_COPY = {
  title: "Billing history",
  description: "Payments for this business: plan charges, extra business slots and module purchases.",
  empty: "No payments yet.",
  openReceipt: "Open receipt",
  reference: "Reference",
} as const;

export type BillingHistoryRow = {
  id: string;
  reference: string | null;
  dateIso: string;
  item: string;
  amount: string;
  status: PaymentOrderStatus;
  statusLabel: string;
  receiptHref: string | null;
};

export function billingItemLabel(
  order: Pick<PaymentOrder, "kind" | "plan" | "moduleCode">,
  moduleNames: Record<string, string> = {},
): string {
  if (order.kind === "slot") return "Extra business slot";
  if (order.kind === "module_purchase") {
    const name = order.moduleCode ? (moduleNames[order.moduleCode] ?? order.moduleCode) : "Add-on module";
    return `Module: ${name}`;
  }
  const label =
    order.plan && order.plan in PLAN_LABEL ? PLAN_LABEL[order.plan as TenantPlan] : "Plan";
  return `${label} plan`;
}

export function billingStatusLabel(status: PaymentOrderStatus): string {
  if (status === "paid") return "Paid";
  if (status === "failed") return "Failed";
  return "Pending";
}

export function buildBillingHistoryRows(
  orders: PaymentOrder[],
  moduleNames: Record<string, string> = {},
): BillingHistoryRow[] {
  return orders.map((order) => ({
    id: order.id,
    reference: order.reference,
    dateIso: order.paidAt ?? order.failedAt ?? order.createdAt,
    item: billingItemLabel(order, moduleNames),
    amount: paymentMoneyWithCurrency(order.amountCents, order.currency),
    status: order.status,
    statusLabel: billingStatusLabel(order.status),
    receiptHref: order.status === "paid" ? `/settings/plan/receipt/${order.id}` : null,
  }));
}
