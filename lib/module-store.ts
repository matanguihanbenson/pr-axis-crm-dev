import { dollarsFromCents } from "@/lib/business-words";
import { getModule, moduleStoreBenefit } from "@/lib/modules";
import { MODULE_STORE_COPY, type ModuleProduct } from "@/lib/payments/module-store";
import { PAYMENT_COPY, pesoFromCentavos } from "@/lib/payments/words";

export type ModuleStoreProduct = ModuleProduct & {
  priceOncePhpCentavos?: number | null;
};

export type ModuleStoreState = "in_plan" | "bought" | "available" | "unavailable";
export type ModuleStoreStatusTone = "ok" | "info" | "muted";
export type ModuleStoreCategory =
  | "payments"
  | "automation"
  | "messaging"
  | "pipeline"
  | "ai"
  | "more";

export type ModuleStoreItem = {
  code: string;
  name: string;
  description: string;
  benefit: string;
  gives: string | null;
  category: ModuleStoreCategory;
  categoryLabel: string;
  state: ModuleStoreState;
  statusLabel: string | null;
  statusTone: ModuleStoreStatusTone | null;
  reason: string | null;
  priceUsd: string | null;
  pricePhp: string | null;
  includedPlanLine: string | null;
};

export const MODULE_STORE_CATEGORY_BY_CODE: Record<string, ModuleStoreCategory> = {
  payment_link: "payments",
  extra_workflow_pack: "automation",
  extra_channel: "messaging",
  extra_pipeline: "pipeline",
  ai: "ai",
  sms: "messaging",
};

export function moduleStoreCategory(code: string): ModuleStoreCategory {
  return MODULE_STORE_CATEGORY_BY_CODE[code] ?? "more";
}

export const MODULE_STORE_PAGE = {
  title: "Module store",
  description: "One-time modules for this account.",
  topLine:
    "Modules are bought once for the whole account and stay even if the plan changes. AI and SMS are never one-time.",
  sectionTitle: "Modules",
  getsLabel: "What you get",
  open: "Open Module store",
  buy: "Buy",
  buyOnce: "Buy once",
  inPlan: "In your plan",
  bought: "Bought",
  available: "Available",
  inPlanBadge: "Included in your plan",
  ownedBadge: "Owned",
  notAvailableStarter: "Not available on Starter",
  emptyTitle: "No modules to show",
  emptyDescription: "There are no one-time modules for sale right now.",
  searchLabel: "Search modules",
  searchPlaceholder: "Search modules",
  categoriesLabel: "Module categories",
  categories: {
    all: "All",
    payments: "Payments",
    automation: "Automations",
    messaging: "Messaging",
    pipeline: "Pipeline",
    ai: "AI",
    more: "More modules",
  },
  inPlanOrOwnedSection: "In your plan or owned",
  availableToBuySection: "Available to buy",
  ownedSectionLine: "A bought module stays after a plan change.",
  moduleCount: (count: number) => `${count} ${count === 1 ? "module" : "modules"}`,
  noMatchesTitle: "No modules match your search.",
  noMatchesDescription: "Try another search or choose All.",
  clearSearch: "Clear search and category",
  detailPlanHeading: "Plan",
  detailStatusHeading: "Status",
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

export const ALL_MODULE_STORE_CATEGORIES = "all" as const;
export type ModuleStoreCategoryFilter =
  | typeof ALL_MODULE_STORE_CATEGORIES
  | ModuleStoreCategory;

export function moduleStoreCategories(
  items: readonly ModuleStoreItem[],
): ModuleStoreCategory[] {
  const seen: ModuleStoreCategory[] = [];
  for (const item of items) {
    if (!seen.includes(item.category)) seen.push(item.category);
  }
  return seen;
}

export function filterModuleStoreItems(
  items: readonly ModuleStoreItem[],
  filter: { search: string; category: ModuleStoreCategoryFilter },
): ModuleStoreItem[] {
  const query = filter.search.trim().toLowerCase();
  return items.filter((item) => {
    if (filter.category !== ALL_MODULE_STORE_CATEGORIES && item.category !== filter.category) {
      return false;
    }
    if (!query) return true;
    return `${item.name} ${item.benefit} ${item.gives ?? ""} ${item.categoryLabel} ${item.description}`
      .toLowerCase()
      .includes(query);
  });
}

export function splitModuleStoreItems(items: readonly ModuleStoreItem[]): {
  owned: ModuleStoreItem[];
  available: ModuleStoreItem[];
} {
  return {
    owned: items.filter((item) => item.state === "in_plan" || item.state === "bought"),
    available: items.filter((item) => item.state === "available" || item.state === "unavailable"),
  };
}

export function buildModuleStoreItems(input: {
  products: readonly ModuleStoreProduct[];
  ownedCodes: readonly string[];
  includedCodes?: readonly string[];
  planRefusal: string | null;
  paymentMethodLine: string | null;
  planName?: string | null;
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
    const category = moduleStoreCategory(product.code);
    const categoryLabel = MODULE_STORE_PAGE.categories[category];
    const includedPlanLine = included.has(product.code)
      ? input.planName
        ? MODULE_STORE_COPY.includedInPlanName(input.planName)
        : MODULE_STORE_COPY.includedInPlan
      : null;

    if (owned.has(product.code)) {
      items.push({
        code: product.code,
        name: product.name,
        description: product.description,
        benefit: words.benefit,
        gives: words.gives,
        category,
        categoryLabel,
        state: "bought",
        statusLabel: MODULE_STORE_PAGE.ownedBadge,
        statusTone: "info",
        reason: null,
        priceUsd,
        pricePhp,
        includedPlanLine,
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
        category,
        categoryLabel,
        state: "in_plan",
        statusLabel: MODULE_STORE_PAGE.inPlanBadge,
        statusTone: "ok",
        reason: null,
        priceUsd,
        pricePhp,
        includedPlanLine,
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
      category,
      categoryLabel,
      state: reason ? "unavailable" : "available",
      statusLabel: starterRestricted
        ? MODULE_STORE_PAGE.notAvailableStarter
        : null,
      statusTone: reason ? null : "muted",
      reason,
      priceUsd,
      pricePhp,
      includedPlanLine,
    });
  }

  return items;
}
