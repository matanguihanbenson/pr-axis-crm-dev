import { dollarsFromCents } from "@/lib/business-words";
import { MODULE_STORE_COPY, type ModuleProduct } from "@/lib/payments/module-store";
import { PAYMENT_COPY, pesoFromCentavos } from "@/lib/payments/words";

export type ModuleStoreProduct = ModuleProduct & {
  priceOncePhpCentavos?: number | null;
};

export type ModuleStoreState = "owned" | "available" | "unavailable";

export type ModuleStoreItem = {
  code: string;
  name: string;
  description: string;
  state: ModuleStoreState;
  reason: string | null;
  priceUsd: string | null;
  pricePhp: string | null;
};

export const MODULE_STORE_PAGE = {
  title: "Module store",
  description: "One-time modules for this account.",
  topLine:
    "Modules are bought once for the whole account and stay after a plan downgrade. AI and SMS are never one-time.",
  sectionTitle: "Modules",
  open: "Open Module store",
  buy: "Buy",
  owned: "Owned",
  emptyTitle: "No modules to show",
  emptyDescription: "There are no one-time modules for sale right now.",
  confirmTitle: (name: string) => `Buy ${name}`,
  confirmBody: (name: string, price: string) =>
    `Pay ${price} for ${name}. ${MODULE_STORE_COPY.keptForGood}`,
  confirmAction: "Continue to payment",
  loading: "Opening checkout",
  started: "Checkout opened",
  startedDetail:
    "Finish the payment in the new tab. This module shows as Owned after the payment is confirmed.",
  notSaved: "Not saved",
  unknownError: "The payment could not be started. Nothing was charged. Try again.",
  ownerLine: "Only the business owner can buy modules.",
} as const;

export function buildModuleStoreItems(input: {
  products: readonly ModuleStoreProduct[];
  ownedCodes: readonly string[];
  planRefusal: string | null;
  paymentMethodLine: string | null;
}): ModuleStoreItem[] {
  const owned = new Set(input.ownedCodes);
  const items: ModuleStoreItem[] = [];

  for (const product of input.products) {
    if (product.neverOneTime) continue;

    const priceUsd =
      product.priceOnceCents === null ? null : `${dollarsFromCents(product.priceOnceCents)} once`;
    const pricePhp =
      product.priceOnceCents === null
        ? null
        : product.priceOncePhpCentavos != null
          ? `${pesoFromCentavos(product.priceOncePhpCentavos)} once`
          : PAYMENT_COPY.noPesoPrice;

    if (owned.has(product.code)) {
      items.push({
        code: product.code,
        name: product.name,
        description: product.description,
        state: "owned",
        reason: null,
        priceUsd,
        pricePhp,
      });
      continue;
    }

    let reason: string | null = null;
    if (!product.active) reason = MODULE_STORE_COPY.notSellable;
    else if (input.planRefusal) reason = input.planRefusal;
    else if (input.paymentMethodLine) reason = input.paymentMethodLine;
    else if (product.priceOnceCents === null) {
      reason =
        product.priceMonthlyCents !== null
          ? MODULE_STORE_COPY.monthlyOnly
          : MODULE_STORE_COPY.notSellable;
    }

    items.push({
      code: product.code,
      name: product.name,
      description: product.description,
      state: reason ? "unavailable" : "available",
      reason,
      priceUsd,
      pricePhp,
    });
  }

  return items;
}
