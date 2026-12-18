import { dollarsFromCents } from "@/lib/business-words";
import { getModule, moduleStoreBenefit } from "@/lib/modules";
import { MODULE_STORE_COPY, type ModuleProduct } from "@/lib/payments/module-store";
import { PAYMENT_COPY, pesoFromCentavos } from "@/lib/payments/words";

export type ModuleStoreProduct = ModuleProduct & {
  priceOncePhpCentavos?: number | null;
};

export type ModuleStoreState = "in_plan" | "bought" | "available" | "unavailable";
export type ModuleStoreStatusTone = "ok" | "info" | "muted";

export type ModuleStoreItem = {
  code: string;
  name: string;
  description: string;
  benefit: string;
  gives: string | null;
  state: ModuleStoreState;
  statusLabel: string | null;
  statusTone: ModuleStoreStatusTone | null;
  reason: string | null;
  priceUsd: string | null;
  pricePhp: string | null;
};

export const MODULE_STORE_PAGE = {
  title: "Module store",
  description: "One-time modules for this account.",
  topLine:
    "Modules are bought once for the whole account and stay even if the plan changes. AI and SMS are never one-time.",
  sectionTitle: "Modules",
  getsLabel: "What you get",
  open: "Open Module store",
  buy: "Buy",
  inPlan: "In your plan",
  bought: "Bought",
  available: "Available",
  notAvailableStarter: "Not available on Starter",
  emptyTitle: "No modules to show",
  emptyDescription: "There are no one-time modules for sale right now.",
  confirmTitle: (name: string) => `Buy ${name}`,
  confirmBody: (name: string, price: string) =>
    `Pay ${price} for ${name}. ${MODULE_STORE_COPY.keptForGood}`,
  confirmAction: "Continue to payment",
  loading: "Buying the module...",
  started: "Checkout opened",
  startedDetail:
    "Finish the payment in the new tab. This module shows as Bought after the payment is confirmed.",
  notSaved: "Not saved",
  unknownError: "The payment could not be started. Nothing was charged. Try again.",
  ownerLine: "Only the business owner can buy modules.",
} as const;

function storeWordsFor(product: ModuleStoreProduct): { benefit: string; gives: string | null } {
  const known = moduleStoreBenefit(product.code);
  if (known) return { benefit: known.does, gives: known.gets };
  const description = product.description.trim();
  if (description) return { benefit: description, gives: null };
  const module = getModule(product.code);
  if (module) return { benefit: module.description, gives: null };
  return { benefit: MODULE_STORE_COPY.noBenefit, gives: null };
}

export function buildModuleStoreItems(input: {
  products: readonly ModuleStoreProduct[];
  ownedCodes: readonly string[];
  includedCodes?: readonly string[];
  planRefusal: string | null;
  paymentMethodLine: string | null;
}): ModuleStoreItem[] {
  const owned = new Set(input.ownedCodes);
  const included = new Set(input.includedCodes ?? []);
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
    const words = storeWordsFor(product);

    if (owned.has(product.code)) {
      items.push({
        code: product.code,
        name: product.name,
        description: product.description,
        benefit: words.benefit,
        gives: words.gives,
        state: "bought",
        statusLabel: MODULE_STORE_PAGE.bought,
        statusTone: "info",
        reason: null,
        priceUsd,
        pricePhp,
      });
      continue;
    }

    if (included.has(product.code)) {
      items.push({
        code: product.code,
        name: product.name,
        description: product.description,
        benefit: words.benefit,
        gives: words.gives,
        state: "in_plan",
        statusLabel: MODULE_STORE_PAGE.inPlan,
        statusTone: "ok",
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

    const starterRestricted = reason !== null && input.planRefusal !== null && reason === input.planRefusal;
    items.push({
      code: product.code,
      name: product.name,
      description: product.description,
      benefit: words.benefit,
      gives: words.gives,
      state: reason ? "unavailable" : "available",
      statusLabel: starterRestricted
        ? MODULE_STORE_PAGE.notAvailableStarter
        : reason
          ? null
          : MODULE_STORE_PAGE.available,
      statusTone: starterRestricted ? null : reason ? null : "muted",
      reason,
      priceUsd,
      pricePhp,
    });
  }

  return items;
}
