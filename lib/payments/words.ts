import { dollarsFromCents } from "@/lib/business-words";
import type { TenantPlan } from "@/lib/db/types";
import {
  PAYMENT_PLAN_LABEL,
  PAYMENT_PLAN_ORDER,
  PLAN_AUDIENCE,
  PLAN_LABEL,
  type PaymentPlanCode,
} from "@/lib/plans";
import { paymentGraceBanner, type PaymentGraceBannerModel, type PaymentGraceInfo } from "./grace";
import type { PaymentMethodView, PaymentProviderId } from "./types";

export type PaymentCatalog = {
  slotOnceCents: number | null;
  slotMonthlyCents: number | null;
  slotOncePhpCentavos: number | null;
  slotMonthlyPhpCentavos: number | null;
  plans: Record<
    PaymentPlanCode,
    {
      limit: number | null;
      staffLimit: number | null;
      priceCents: number | null;
      pricePhpCentavos: number | null;
    }
  >;
};

export type PaymentOption = {
  provider: PaymentProviderId;
  label: string;
};

export type PaymentPlanView = {
  value: PaymentPlanCode;
  label: string;
  audience: string;
  isFree: boolean;
  isCurrent: boolean;
  limitLine: string;
  priceUsd: string;
  pricePhp: string;
  canUpgrade: boolean;
  upgradeLabel: string | null;
  purchaseOptions: PaymentOption[];
  missingLine: string | null;
};

export type PaymentScreenModel = {
  currentPlanLabel: string;
  graceBanner: PaymentGraceBannerModel | null;
  setupLine: string | null;
  upgradeRule: string;
  methods: PaymentMethodView[];
  showUsd: boolean;
  showPhp: boolean;
  plans: PaymentPlanView[];
  slot: {
    onceUsd: string;
    oncePhp: string;
    monthlyUsd: string;
    monthlyPhp: string;
    buyLabel: string;
    canBuy: boolean;
    purchaseOptions: PaymentOption[];
    missingLine: string | null;
  };
};

export const PAYMENT_COPY = {
  title: "Plan and payment",
  description: "Your current plan, the plans you can move to, and the price of a slot.",
  notSetUp:
    "Payments are not set up yet. Add PAYMONGO_SECRET_KEY, PAYMONGO_PUBLIC_KEY and PAYMONGO_WEBHOOK_SECRET to .env, then restart the app.",
  methodUnavailable: "That payment method is not available. Choose another one.",
  noMethod: "No payment method is turned on. Ask the platform admin to turn one on.",
  rateRefusal: "Too many requests. Try again in a minute.",
  onlyOwner: "Only the owner can pay for this business.",
  choose: "Choose what to pay for.",
  notUpgrade: "This business cannot move to that plan.",
  startFailed: "The payment could not be started. Nothing was charged. Try again.",
  noPesoPrice: "No peso price is set.",
  planPriceNotSet: (plan: PaymentPlanCode) =>
    `Plan price is not set yet. Add plan_price_${plan} and plan_price_${plan}_php in system_settings, then try again.`,
  slotPriceNotSet:
    "The slot price is not set yet. Add business_slot_price and business_slot_price_php in system_settings, then try again.",
  upgradeRule:
    "A plan upgrade charges the full new-plan price today. The new plan starts at once. No credit is given for unused days on the old plan.",
  slotKept: "This slot is yours to keep. An empty slot costs nothing.",
  back: "Back to plan and payment",
  returnPendingTitle: "Thank you. Waiting for confirmation.",
  returnPendingBody:
    "The payment has not been confirmed yet. This page reads the order status from the database. Reload the page to check again.",
  returnPaidTitle: "Thank you. Payment confirmed.",
  returnPaidSlotBody: "Your payment is confirmed and your slot is ready.",
  returnPaidPlanBody: "Your payment is confirmed and your new plan is active.",
  returnFailedTitle: "That payment did not complete.",
  returnFailedBody: "Nothing changed. Try again from plan and payment.",
  returnMissing: "This order was not found for this business.",
} as const;

export function pesoFromCentavos(centavos: number): string {
  const safe = Number.isFinite(centavos) ? Math.max(0, Math.round(centavos)) : 0;
  const whole = Math.floor(safe / 100);
  const rest = safe % 100;
  const amount = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: rest === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(whole + rest / 100);
  return `\u20b1${amount}`;
}

function usdLine(cents: number, suffix: string): string {
  return `${dollarsFromCents(cents)} ${suffix}`;
}

function phpLine(centavos: number, suffix: string): string {
  return `${pesoFromCentavos(centavos)} ${suffix}`;
}

function countLine(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

function purchaseLabel(input: {
  phrase: string;
  provider: PaymentProviderId;
  showProvider: boolean;
  usdCents?: number | null;
  phpCentavos?: number | null;
}): string | null {
  const suffix = input.showProvider
    ? input.provider === "polar"
      ? " with Polar"
      : " with PayMongo"
    : "";
  if (input.provider === "polar" && input.usdCents != null) {
    return `${input.phrase}${suffix} for ${dollarsFromCents(input.usdCents)}`;
  }
  if (input.provider === "paymongo" && input.phpCentavos != null) {
    return `${input.phrase}${suffix} for ${pesoFromCentavos(input.phpCentavos)}`;
  }
  return null;
}

export function paymentScreenModel(input: {
  currentPlan: TenantPlan;
  catalog: PaymentCatalog;
  configured: boolean;
  methods?: PaymentMethodView[];
  grace?: PaymentGraceInfo | null;
}): PaymentScreenModel {
  const currentIndex = PAYMENT_PLAN_ORDER.findIndex((plan) => plan === input.currentPlan);
  const { catalog, configured } = input;
  const methods: PaymentMethodView[] = (
    input.methods ?? [
      {
        id: "paymongo",
        label: "PayMongo",
        enabled: true,
        configured,
        available: configured,
        missingLine: configured ? null : PAYMENT_COPY.notSetUp,
      },
    ]
  ).filter((method) => method.enabled);
  const available = methods.filter((method) => method.available);
  const enabledMissing = methods.find((method) => method.enabled && method.missingLine);
  const setupLine = available.length > 0 ? null : (enabledMissing?.missingLine ?? PAYMENT_COPY.noMethod);
  const showUsd =
    input.methods === undefined || methods.some((method) => method.id === "polar");
  const showPhp =
    input.methods === undefined || methods.some((method) => method.id === "paymongo");

  const plans = PAYMENT_PLAN_ORDER.map((value, index) => {
    const label = PAYMENT_PLAN_LABEL[value];
    const audience = PLAN_AUDIENCE[value];
    const details = catalog.plans[value];
    const isCurrent = value === input.currentPlan;
    const isFree = value === "starter";
    const isHigher = currentIndex >= 0 && index > currentIndex;

    const businessLine =
      details.limit === null
        ? null
        : countLine(details.limit, "business", "businesses");
    const seatLine =
      details.staffLimit === null
        ? null
        : countLine(details.staffLimit, "staff seat", "staff seats");
    const limitLine =
      businessLine !== null && seatLine !== null
        ? `Includes ${businessLine} and ${seatLine}.`
        : "The plan limits are not set.";

    const priceUsd = isFree
      ? "Free"
      : details.priceCents === null
        ? "Plan price is not set."
        : usdLine(details.priceCents, "a month per account");
    const phpCentavos = details.pricePhpCentavos;
    const pricePhp = isFree
      ? "Free"
      : phpCentavos === null
        ? PAYMENT_COPY.noPesoPrice
        : phpLine(phpCentavos, "a month per account");

    const purchaseOptions: PaymentOption[] = [];
    if (!isFree && isHigher) {
      for (const method of available) {
        const optionLabel = purchaseLabel({
          phrase: `Upgrade to ${label}`,
          provider: method.id,
          showProvider: available.length > 1,
          usdCents: details.priceCents,
          phpCentavos,
        });
        if (optionLabel) purchaseOptions.push({ provider: method.id, label: optionLabel });
      }
    }

    const upgradeLabel = purchaseOptions[0]?.label ?? null;
    const canUpgrade = purchaseOptions.length > 0;
    const missingLine =
      !isFree && isHigher && available.length > 0 && purchaseOptions.length === 0
        ? PAYMENT_COPY.planPriceNotSet(value)
        : null;

    return {
      value,
      label,
      audience,
      isFree,
      isCurrent,
      limitLine,
      priceUsd,
      pricePhp,
      canUpgrade,
      upgradeLabel,
      purchaseOptions,
      missingLine,
    };
  });

  const slotOncePhp = catalog.slotOncePhpCentavos;
  const slotMonthlyPhp = catalog.slotMonthlyPhpCentavos;
  const slotPurchaseOptions: PaymentOption[] = [];
  for (const method of available) {
    const label = purchaseLabel({
      phrase: "Buy a slot",
      provider: method.id,
      showProvider: available.length > 1,
      usdCents: catalog.slotOnceCents,
      phpCentavos: slotOncePhp,
    });
    if (label) slotPurchaseOptions.push({ provider: method.id, label });
  }
  const slotBuyLabel = slotPurchaseOptions[0]?.label ?? "Buy a slot";
  const slotCanBuy = slotPurchaseOptions.length > 0;
  const slotMissingLine =
    available.length > 0 && slotPurchaseOptions.length === 0
      ? PAYMENT_COPY.slotPriceNotSet
      : null;

  return {
    currentPlanLabel: PLAN_LABEL[input.currentPlan],
    graceBanner: paymentGraceBanner(input.grace),
    setupLine,
    upgradeRule: PAYMENT_COPY.upgradeRule,
    methods,
    showUsd,
    showPhp,
    plans,
    slot: {
      onceUsd:
        catalog.slotOnceCents === null
          ? "Slot price is not set."
          : usdLine(catalog.slotOnceCents, "once"),
      oncePhp: slotOncePhp === null ? PAYMENT_COPY.noPesoPrice : phpLine(slotOncePhp, "once"),
      monthlyUsd:
        catalog.slotMonthlyCents === null
          ? "Monthly price is not set."
          : usdLine(catalog.slotMonthlyCents, "a month while a business uses it"),
      monthlyPhp:
        slotMonthlyPhp === null
          ? PAYMENT_COPY.noPesoPrice
          : phpLine(slotMonthlyPhp, "a month while a business uses it"),
      buyLabel: slotBuyLabel,
      canBuy: slotCanBuy,
      purchaseOptions: slotPurchaseOptions,
      missingLine: slotMissingLine,
    },
  };
}

