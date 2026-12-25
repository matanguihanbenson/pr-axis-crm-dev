import { dollarsFromCents } from "@/lib/business-words";
import type { TenantPlan } from "@/lib/db/types";
import {
  formatCount,
  PLAN_FEATURE_KEYS,
  type LimitValue,
  type PlanDefinition,
  type PlanFeatureKey,
  type PlanLimitState,
} from "@/lib/limits";
import {
  PAYMENT_PLAN_LABEL,
  PAYMENT_PLAN_ORDER,
  PLAN_AUDIENCE,
  PLAN_LABEL,
  type PaymentPlanCode,
} from "@/lib/plans";
import { dayMonthWords } from "./plan-change";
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
  isFeatured: boolean;
  limitLine: string;
  priceUsd: string;
  pricePhp: string;
  priceUsdWithCurrency: string;
  pricePhpWithCurrency: string;
  includes: string[];
  buttonLabel: string;
  buttonKind: "current" | "upgrade" | "downgrade";
  loadingLabel: string;
  canChange: boolean;
  changeProvider: PaymentProviderId | null;
  canUpgrade: boolean;
  upgradeLabel: string | null;
  purchaseOptions: PaymentOption[];
  missingLine: string | null;
  canSchedule: boolean;
  scheduleLabel: string | null;
};

export type PaymentScreenModel = {
  currentPlanLabel: string;
  graceBanner: PaymentGraceBannerModel | null;
  setupLine: string | null;
  upgradeRule: string;
  scheduledChange: { planLabel: string; dateLabel: string } | null;
  state: {
    visible: boolean;
    kind: "paid" | "cancelled" | "scheduled";
    title: string;
    body: string;
    canKeep: boolean;
    canStay: boolean;
  };
  cancel: { visible: boolean; disabled: boolean; body: string };
  /** The live provider check: still running, or failed and open to a retry. */
  providerCheck: { pending: boolean; unknown: boolean };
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
  popupBlocked: "The checkout tab was blocked. Allow pop-ups for this site and try again.",
  samePlan: "This business is already on that plan.",
  notChange: "This business cannot move to that plan.",
  notDowngrade: "Use the scheduled move for a lower plan.",
  planChangeFailed: "The plan change could not be saved. Nothing changed. Try again.",
  changeUnavailable:
    "The plan could not be changed right now. Nothing changed. Ask the platform team for help.",
  planChangedTitle: "Plan changed",
  planChangedCharge: (planLabel: string, chargeWords: string, nextWords: string, dateLabel: string) =>
    `You are on ${planLabel} now. We charged ${chargeWords} today. Your next bill is ${nextWords} on ${dateLabel}.`,
  planChangedNone: (planLabel: string, nextWords: string, dateLabel: string) =>
    `You are on ${planLabel} now. Nothing extra was charged today. Your next bill is ${nextWords} on ${dateLabel}.`,
  planChangedPending: (planLabel: string, nextWords: string, dateLabel: string) =>
    `You are on ${planLabel} now. The amount charged today is being confirmed. Your next bill is ${nextWords} on ${dateLabel}.`,
  planChangeNotSaved: "Plan not changed",
  changeUnknown:
    "The plan change is not confirmed yet. Nothing more will be charged now. Open this page again and it will show the truth.",
  returnReference: (reference: string) => `Reference: ${reference}`,
  upgradeEndingKept:
    "Your new plan is on. The old ending could not be removed at Polar, so it may still run. Try again from this page, or ask the platform team for help.",
  polarPermission:
    "Polar refused this because pr-axis has not granted the app's Polar key the subscriptions:read and subscriptions:write permissions. Nothing changed. Ask pr-axis to add them to POLAR_ACCESS_TOKEN, then try again.",
  stayButton: (planLabel: string) => `Stay on ${planLabel}`,
  stayTitle: "Staying on your plan",
  stayDone: (planLabel: string, dateLabel: string) =>
    `Stays on ${planLabel}. Nothing changes on ${dateLabel}.`,
  schedulePolarFailed:
    "The plan move could not be set up at Polar. Nothing changed. Ask the platform team for help.",
  noPesoPrice: "No peso price is set.",
  planPriceNotSet: (plan: PaymentPlanCode) =>
    `Plan price is not set yet. Add plan_price_${plan} and plan_price_${plan}_php in system_settings, then try again.`,
  slotPriceNotSet:
    "The slot price is not set yet. Add business_slot_price and business_slot_price_php in system_settings, then try again.",
  upgradeRule:
    "An up-plan move starts the new plan today. The difference for the rest of this month is charged today, and the days you already paid are not returned. Your next bill is the full new price. A down-plan move is scheduled for the end of the paid period; the current plan stays until that date, then the account drops and the next charge is the new price. Nothing changes before you confirm.",
  planSectionTitle: "Plans",
  planIncludesTitle: "What's included",
  currentPlan: "Current plan",
  upgrade: "Upgrade",
  switchToGrowth: "Switch to Growth",
  moveToStarter: "Move to Starter",
  movingTo: (planLabel: string) => `Moving you to ${planLabel}...`,
  scheduledChange: (planLabel: string, dateLabel: string) =>
    `Scheduled: ${planLabel} starts on ${dateLabel}.`,
  planChangeScheduledTitle: "Plan change scheduled",
  planChangeScheduled: (planLabel: string, dateLabel: string) =>
    `Move to ${planLabel} scheduled for ${dateLabel}.`,
  planChangeScheduledNoDate: (planLabel: string) =>
    `Move to ${planLabel} is scheduled for the end of your paid month. The payment provider confirms the exact date.`,
  cancelSectionTitle: "Cancel subscription",
  cancelButton: "Cancel subscription",
  cancelTitle: "Cancel subscription?",
  cancelBody: (planLabel: string, dateLabel: string | null) =>
    dateLabel
      ? `The subscription ends on ${dateLabel}. ${planLabel} stays on until that day. On that day the account becomes Starter.`
      : `The subscription ends at the end of the paid month. ${planLabel} stays on until then, and the account then becomes Starter.`,
  cancelDoneTitle: "Subscription cancelled",
  cancelDone: (planLabel: string, dateLabel: string | null) =>
    dateLabel
      ? `Subscription cancelled. ${planLabel} stays on until ${dateLabel}. Then the account becomes Starter.`
      : `Subscription cancelled. ${planLabel} stays on until the end of the paid month. Then the account becomes Starter.`,
  cancelNotSaved: "Subscription not cancelled",
  stateSectionTitle: "Subscription",
  stateActiveTitle: "Subscription active",
  stateNoProviderTitle: "No live subscription",
  checkProviderAgain: "Check again",
  stateCheckingTitle: "Checking the provider",
  stateCheckingBody: (planLabel: string, dateLabel: string | null) =>
    `${planLabel} is on record${dateLabel ? ` until ${dateLabel}` : ""}. We are checking with the payment provider now.`,
  stateProviderUnknownBody: (planLabel: string, dateLabel: string | null) =>
    `${planLabel} is on record${dateLabel ? ` until ${dateLabel}` : ""}. The provider could not be reached, so this may be out of date. Open this page again to check.`,
  statePaymongoBody: (planLabel: string, dateLabel: string | null) =>
    `${planLabel} is paid through PayMongo${dateLabel ? ` until ${dateLabel}` : ""}. Stopping it is handled by the platform team. Reply to the email that sent your receipt to reach them.`,
  stateNoProviderBody: (planLabel: string) =>
    `${planLabel} has no live subscription here, so nothing will renew. Ask the platform team for help.`,
  stateActiveBody: (planLabel: string, dateLabel: string | null) =>
    dateLabel
      ? `${planLabel} is paid until ${dateLabel}. It renews on that date.`
      : `${planLabel} is paid. The next bill date is not known yet.`,
  stateCancelledTitle: "Subscription cancelled",
  stateCancelledBody: (planLabel: string, dateLabel: string | null) =>
    dateLabel
      ? `${planLabel} stays on until ${dateLabel}. On that day the account becomes Starter.`
      : `${planLabel} stays on until the end of the paid month. Then the account becomes Starter.`,
  stateScheduledTitle: "Plan change scheduled",
  stateScheduledBody: (planLabel: string, targetLabel: string, dateLabel: string | null) =>
    dateLabel
      ? `${targetLabel} starts on ${dateLabel}. ${planLabel} stays on until then.`
      : `${targetLabel} starts at the end of the paid month. ${planLabel} stays on until then.`,
  keepButton: "Keep my subscription",
  keepTitle: "Keep my subscription?",
  keepConfirm: (planLabel: string, dateLabel: string | null) =>
    dateLabel
      ? `The subscription will renew as before. ${planLabel} stays on after ${dateLabel}.`
      : `The subscription will renew as before. ${planLabel} stays on after the paid month.`,
  keepDoneTitle: "Subscription kept",
  keepDone: (planLabel: string, dateLabel: string | null) =>
    dateLabel
      ? `Subscription kept. ${planLabel} renews as before after ${dateLabel}.`
      : `Subscription kept. ${planLabel} renews as before.`,
  keepNotSaved: "Subscription not kept",
  checkoutOpened: "Checkout opened",
  checkoutOpenedBody: (planLabel: string) =>
    `Finish the payment in the new tab to move to ${planLabel}.`,
  slotKept: "This slot is yours to keep. An empty slot costs nothing.",
  back: "Back to plan and payment",
  checkAgain: "Check again",
  checking: "Checking your payment…",
  returnPendingTitle: "We are still confirming your payment…",
  returnPendingBody:
    "We have not received the paid confirmation from the payment provider yet. This page reads the saved order from our server. Check again in a moment.",
  returnPaidTitle: "Payment received",
  returnPaidPlan: (planLabel: string, email: string | null) =>
    `Payment received. Your plan is now ${planLabel}.${email ? ` A receipt is on its way to ${email}.` : ""}`,
  returnPaidSlot: (email: string | null) =>
    `Payment received. Your extra business slot is ready.${email ? ` A receipt is on its way to ${email}.` : ""}`,
  returnPaidModule: (email: string | null) =>
    `Payment received. Your add-on module is now on this account.${email ? ` A receipt is on its way to ${email}.` : ""}`,
  returnFailedTitle: "Payment failed",
  returnFailedBody:
    "The payment did not complete, so nothing changed on your account. Try again from Plan and payment, or use another card.",
  returnMissingTitle: "Payment order not found",
  returnMissingBody:
    "We could not find this payment order for this business. Open Plan and payment to check your plan or start again.",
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

const PLAN_FEATURE_LABELS: Record<PlanFeatureKey, string> = {
  email_branding: "Email branding",
  invoice_pdf_attachment: "Invoice PDF attachment",
  automations: "Automations",
  store: "Store buying",
};

function limitWords(value: LimitValue, one: string, many: string): string | null {
  if (value === null) return null;
  if (value === "unlimited") return `Unlimited ${many}`;
  return `${formatCount(value)} ${value === 1 ? one : many}`;
}

function fileLimitWords(value: LimitValue): string | null {
  if (value === null) return null;
  if (value === "unlimited") return "Unlimited files";
  if (value >= 1024 && value % 1024 === 0) {
    return `${formatCount(value / 1024)} GB of files`;
  }
  return `${formatCount(value)} MB of files`;
}

function planIncludes(
  definition: PlanDefinition | null | undefined,
  details: PaymentCatalog["plans"][PaymentPlanCode],
): string[] {
  if (!definition) {
    const lines: string[] = [];
    if (details.limit !== null) lines.push(countLine(details.limit, "business", "businesses"));
    if (details.staffLimit !== null) {
      lines.push(countLine(details.staffLimit, "staff seat", "staff seats"));
    }
    return lines;
  }

  const lines: string[] = [];
  const add = (line: string | null) => {
    if (line) lines.push(line);
  };
  add(limitWords(definition.limits.businesses, "business", "businesses"));
  add(limitWords(definition.limits.staff_seats, "staff seat", "staff seats"));
  add(limitWords(definition.limits.contacts, "contact", "contacts"));
  add(limitWords(definition.limits.invoices_month, "invoice a month", "invoices a month"));
  add(
    limitWords(
      definition.limits.find_searches_day,
      "Find clients search a day",
      "Find clients searches a day",
    ),
  );
  add(limitWords(definition.limits.find_search_rows, "row per search", "rows per search"));
  add(
    limitWords(
      definition.limits.custom_fields,
      "custom field per record type",
      "custom fields per record type",
    ),
  );
  add(fileLimitWords(definition.limits.files_mb));
  add(limitWords(definition.limits.emails_month, "email a month", "emails a month"));
  for (const feature of PLAN_FEATURE_KEYS) {
    if (definition.features[feature] === true) lines.push(PLAN_FEATURE_LABELS[feature]);
  }
  return lines;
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

export type PaymentScreenModelInput = {
  currentPlan: TenantPlan;
  catalog: PaymentCatalog;
  configured: boolean;
  methods?: PaymentMethodView[];
  grace?: PaymentGraceInfo | null;
  scheduledPlan?: string | null;
  scheduledPlanAt?: string | null;
  timezone?: string | null;
  periodEnd?: string | null;
  planState?: PlanLimitState | null;
  /** The provider that holds this business's paid subscription, when one does. */
  paidProvider?: PaymentProviderId | null;
  /** The plan Polar holds for the next cycle, when the live read names one. */
  providerPendingPlan?: TenantPlan | null;
  /** The day Polar applies that change, when the live read names one. */
  providerPendingAt?: string | null;
  /** True while the live provider answer is still on its way. */
  providerPending?: boolean;
  /** True when the live provider read failed, so the stored answer is only a guess. */
  providerUnknown?: boolean;
};

export function paymentScreenModel(input: PaymentScreenModelInput): PaymentScreenModel {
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
    const isLower = currentIndex >= 0 && index < currentIndex;
    const definition = input.planState?.plans[value] ?? null;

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
    const priceUsdWithCurrency = isFree
      ? "Free"
      : details.priceCents === null
        ? "Plan price is not set."
        : `${dollarsFromCents(details.priceCents)} USD a month per account`;
    const pricePhpWithCurrency = isFree
      ? "Free"
      : phpCentavos === null
        ? PAYMENT_COPY.noPesoPrice
        : `${pesoFromCentavos(phpCentavos)} PHP a month per account`;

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
    const firstAvailable = available[0] ?? null;
    const changeProvider: PaymentProviderId | null = isCurrent
      ? null
      : isHigher
        ? (purchaseOptions[0]?.provider ?? null)
        : isFree
          ? (firstAvailable?.id ?? null)
          : (available.find((method) =>
              method.id === "polar"
                ? details.priceCents !== null && details.priceCents > 0
                : details.pricePhpCentavos !== null && details.pricePhpCentavos > 0,
            )?.id ?? null);
    const missingLine =
      !isCurrent && !isFree && available.length > 0 && changeProvider === null
        ? PAYMENT_COPY.planPriceNotSet(value)
        : null;
    const buttonLabel = isCurrent
      ? PAYMENT_COPY.currentPlan
      : isHigher
        ? PAYMENT_COPY.upgrade
        : value === "crm_system"
          ? PAYMENT_COPY.switchToGrowth
          : PAYMENT_COPY.moveToStarter;
    const buttonKind: PaymentPlanView["buttonKind"] = isCurrent
      ? "current"
      : isHigher
        ? "upgrade"
        : "downgrade";

    return {
      value,
      label,
      audience,
      isFree,
      isCurrent,
      isFeatured: value === "crm_system",
      limitLine,
      priceUsd,
      pricePhp,
      priceUsdWithCurrency,
      pricePhpWithCurrency,
      includes: planIncludes(definition, details),
      buttonLabel,
      buttonKind,
      loadingLabel: PAYMENT_COPY.movingTo(label),
      canChange: changeProvider !== null,
      changeProvider,
      canUpgrade,
      upgradeLabel,
      purchaseOptions,
      missingLine,
      canSchedule: isLower,
      scheduleLabel: isLower ? `Move to ${label}` : null,
    };
  });

  const knownPlan = (plan: string | null | undefined): plan is TenantPlan =>
    plan === "starter" || plan === "crm_system" || plan === "full_automate";
  // Polar is the truth for the next cycle: a change it holds appears here even
  // when this app never recorded one, and its date wins over a stored guess.
  const scheduledPlan = knownPlan(input.providerPendingPlan)
    ? input.providerPendingPlan
    : knownPlan(input.scheduledPlan)
      ? input.scheduledPlan
      : null;
  const scheduledAt =
    (scheduledPlan === input.providerPendingPlan ? input.providerPendingAt : null) ??
    input.scheduledPlanAt ??
    null;
  let scheduledChange: { planLabel: string; dateLabel: string } | null = null;
  if (scheduledPlan && scheduledAt) {
    const when = new Date(scheduledAt);
    if (!Number.isNaN(when.getTime())) {
      let dateLabel: string;
      try {
        dateLabel = new Intl.DateTimeFormat("en-GB", {
          timeZone: input.timezone ?? "Asia/Manila",
          day: "numeric",
          month: "long",
        }).format(when);
      } catch {
        dateLabel = when.toISOString().slice(0, 10);
      }
      scheduledChange = { planLabel: PLAN_LABEL[scheduledPlan], dateLabel };
    }
  }

  const periodEndIso =
    input.periodEnd && !Number.isNaN(Date.parse(input.periodEnd)) ? input.periodEnd : null;
  const periodEndWords = periodEndIso
    ? dayMonthWords(periodEndIso, input.timezone ?? "Asia/Manila")
    : null;
  const paidProvider: PaymentProviderId | null = input.paidProvider ?? null;
  const providerPending = input.providerPending === true;
  const providerUnknown = input.providerUnknown === true;
  const cancel = {
    // Only a Polar subscription has a cancel press. PayMongo stops are handled
    // by the platform team, and a row with no provider has nothing to cancel.
    // While the provider answer is on its way the press shows, disabled, so it
    // never pops in after the page has settled.
    visible:
      input.currentPlan !== "starter" &&
      scheduledChange === null &&
      (providerPending || paidProvider === "polar"),
    disabled: providerPending || providerUnknown,
    body: PAYMENT_COPY.cancelBody(PLAN_LABEL[input.currentPlan], periodEndWords),
  };
  const currentLabel = PLAN_LABEL[input.currentPlan];
  const scheduledDateLabel = scheduledChange?.dateLabel ?? null;
  const state: PaymentScreenModel["state"] =
    input.currentPlan === "starter"
      ? { visible: false, kind: "paid", title: "", body: "", canKeep: false, canStay: false }
      : scheduledPlan === "starter"
        ? {
            visible: true,
            kind: "cancelled",
            title: PAYMENT_COPY.stateCancelledTitle,
            body:
              paidProvider === "polar"
                ? PAYMENT_COPY.stateCancelledBody(currentLabel, scheduledDateLabel ?? periodEndWords)
                : PAYMENT_COPY.statePaymongoBody(currentLabel, scheduledDateLabel ?? periodEndWords),
            canKeep: paidProvider === "polar",
            canStay: false,
          }
        : scheduledPlan
          ? {
              visible: true,
              kind: "scheduled",
              title: PAYMENT_COPY.stateScheduledTitle,
              body: PAYMENT_COPY.stateScheduledBody(
                currentLabel,
                PLAN_LABEL[scheduledPlan],
                scheduledDateLabel,
              ),
              canKeep: false,
              canStay: true,
            }
          : {
              visible: true,
              kind: "paid",
              title: providerPending
                ? PAYMENT_COPY.stateCheckingTitle
                : paidProvider === null
                  ? PAYMENT_COPY.stateNoProviderTitle
                  : PAYMENT_COPY.stateActiveTitle,
              body: providerPending
                ? PAYMENT_COPY.stateCheckingBody(currentLabel, periodEndWords)
                : providerUnknown
                  ? PAYMENT_COPY.stateProviderUnknownBody(currentLabel, periodEndWords)
                : paidProvider === "polar"
                  ? PAYMENT_COPY.stateActiveBody(currentLabel, periodEndWords)
                  : paidProvider === "paymongo"
                    ? PAYMENT_COPY.statePaymongoBody(currentLabel, periodEndWords)
                    : PAYMENT_COPY.stateNoProviderBody(currentLabel),
              canKeep: false,
              canStay: false,
            };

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
    scheduledChange,
    state,
    cancel,
    providerCheck: { pending: providerPending, unknown: providerUnknown },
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

