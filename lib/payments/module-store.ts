export type ModuleBilling = "once" | "month";

export type ModuleProduct = {
  code: string;
  name: string;
  description: string;
  priceOnceCents: number | null;
  priceMonthlyCents: number | null;
  neverOneTime: boolean;
  active: boolean;
};

export type ModuleEntitlement = {
  id: string;
  tenantId: string;
  moduleCode: string;
  billing: ModuleBilling;
  amountCents: number;
  currency: string;
  paidAt: string;
  paymentOrderId: string | null;
};

export type ModulePurchaseRow = {
  tenantId: string;
  businessName: string;
  moduleCode: string;
  moduleName: string;
  billing: ModuleBilling;
  amountCents: number;
  currency: string;
  paidAt: string;
};

/** Module codes that a bought entitlement can turn on in the module gate. */
export const MODULE_PRODUCT_CODES = [
  "payment_link",
  "extra_workflow_pack",
  "extra_channel",
  "extra_pipeline",
] as const;

export const MODULE_STORE_COPY = {
  keptForGood: "This module is yours for good on this account.",
  includedInPlan: "Included in your plan.",
  includedInPlanName: (planName: string) => `Included in the ${planName} plan.`,
  boughtOnce: "Bought once and kept for good.",
  oneTimePrice: "One-time price",
  staysAfterPlanChange: "Stays yours after a plan downgrade.",
  noBenefit: "Adds more room for this part of your account.",
  runningCostOneTime:
    "AI and SMS cannot be bought once, because they cost money every time they run.",
  productMissing: "That module is not for sale.",
  notSellable: "That module cannot be bought right now.",
  alreadyOwned: "This module is already on this account.",
  monthlyOnly: "This module has a monthly price only.",
  returnPaidBody: "Your payment is confirmed and this module is yours for good on this account.",
} as const;
