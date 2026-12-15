import type { TenantPlan } from "@/lib/db/types";
import { PLAN_LABEL } from "@/lib/plans";

/**
 * The approved plan limits engine, pure side. The ceilings live in
 * system_settings and are read at runtime through plan_limits_state(); this
 * file only maps keys, turns usage into the three answers (limit, used, may
 * this happen) and writes the shared plain lines.
 */

export type PlanCode = TenantPlan;
export type CustomFieldRecordType = "person" | "deal" | "company";

export const PLAN_ORDER: readonly PlanCode[] = ["starter", "crm_system", "full_automate"];

export const PLAN_LIMIT_KEYS = [
  "businesses",
  "staff_seats",
  "contacts",
  "invoices_month",
  "find_searches_day",
  "find_search_rows",
  "custom_fields",
  "files_mb",
  "emails_month",
] as const;
export type PlanLimitKey = (typeof PLAN_LIMIT_KEYS)[number];

export const PLAN_FEATURE_KEYS = [
  "email_branding",
  "invoice_pdf_attachment",
  "automations",
  "store",
] as const;
export type PlanFeatureKey = (typeof PLAN_FEATURE_KEYS)[number];

/** null means the setting is missing or malformed, so the gate fails closed. */
export type LimitValue = number | "unlimited" | null;
export type FeatureValue = boolean | null;

export type PlanDefinition = {
  limits: Record<PlanLimitKey, LimitValue>;
  features: Record<PlanFeatureKey, FeatureValue>;
};

export type PlanLimitUsage = {
  businesses: number;
  business_slots: number;
  staff_seats: number;
  contacts: number;
  invoices_month: number;
  find_searches_day: number;
  custom_fields: Record<CustomFieldRecordType, number>;
  files_bytes: number;
  emails_month: number;
};

export type PlanLimitState = {
  plan: PlanCode;
  limits: Record<PlanLimitKey, LimitValue>;
  features: Record<PlanFeatureKey, FeatureValue>;
  plans: Record<PlanCode, PlanDefinition>;
  usage: PlanLimitUsage;
};

const LIMIT_PREFIX: Record<PlanLimitKey, string> = {
  businesses: "business_limit",
  staff_seats: "staff_seat_limit",
  contacts: "contact_limit",
  invoices_month: "invoice_month_limit",
  find_searches_day: "find_search_day_limit",
  find_search_rows: "find_search_row_limit",
  custom_fields: "custom_field_limit",
  files_mb: "file_storage_mb_limit",
  emails_month: "email_month_limit",
};

const FEATURE_PREFIX: Record<PlanFeatureKey, string> = {
  email_branding: "feature_email_branding",
  invoice_pdf_attachment: "feature_invoice_pdf_attachment",
  automations: "feature_automations",
  store: "feature_store",
};

const FEATURE_LABEL: Record<PlanFeatureKey, string> = {
  email_branding: "Email branding",
  invoice_pdf_attachment: "Invoice PDF attachment",
  automations: "Automations",
  store: "Store buying",
};

const MB = 1024 * 1024;

export function isPlanCode(value: string): value is PlanCode {
  return value === "starter" || value === "crm_system" || value === "full_automate";
}

export function planLabel(plan: PlanCode): string {
  return PLAN_LABEL[plan];
}

export function nextPlan(plan: PlanCode): PlanCode | null {
  const index = PLAN_ORDER.indexOf(plan);
  if (index < 0 || index >= PLAN_ORDER.length - 1) return null;
  return PLAN_ORDER[index + 1] ?? null;
}

export function limitSettingKey(key: PlanLimitKey, plan: PlanCode): string {
  return `${LIMIT_PREFIX[key]}_${plan}`;
}

export function featureSettingKey(feature: PlanFeatureKey, plan: PlanCode): string {
  return `${FEATURE_PREFIX[feature]}_${plan}`;
}

export function normalizeLimitValue(value: unknown): LimitValue {
  if (value === -1 || value === "-1") return "unlimited";
  if (typeof value === "string" && value.trim().toLowerCase() === "unlimited") return "unlimited";
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) return Math.floor(value);
  if (typeof value === "string" && /^\d+$/.test(value.trim())) return Number(value.trim());
  return null;
}

export function normalizeFeatureValue(value: unknown): FeatureValue {
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  return null;
}

export function formatCount(value: number): string {
  return Math.max(0, Math.floor(value)).toLocaleString("en-US");
}

function recordTypeOf(options?: LimitOptions): CustomFieldRecordType {
  return options?.recordType ?? "person";
}

function formatLimitWithUnit(limit: number, key: PlanLimitKey, options?: LimitOptions): string {
  const count = formatCount(limit);
  if (key === "files_mb") {
    if (limit >= 1024 && limit % 1024 === 0) return `${formatCount(limit / 1024)} GB of files`;
    return `${count} MB of files`;
  }
  if (key === "businesses") return `${count} ${limit === 1 ? "business" : "businesses"}`;
  if (key === "staff_seats") return `${count} ${limit === 1 ? "staff seat" : "staff seats"}`;
  if (key === "contacts") return `${count} ${limit === 1 ? "contact" : "contacts"}`;
  if (key === "invoices_month") return `${count} ${limit === 1 ? "invoice" : "invoices"} this month`;
  if (key === "find_searches_day") {
    return `${count} Find clients ${limit === 1 ? "search" : "searches"} today`;
  }
  if (key === "find_search_rows") return `${count} ${limit === 1 ? "row" : "rows"} per search`;
  if (key === "custom_fields") {
    return `${count} ${limit === 1 ? "field" : "fields"} for a ${recordTypeOf(options)}`;
  }
  return `${count} ${limit === 1 ? "email" : "emails"} this month`;
}

/** The base plan limit, plus any open business slots when the key is businesses. */
export function effectiveLimit(state: PlanLimitState, key: PlanLimitKey): LimitValue {
  const raw = state.plans[state.plan]?.limits[key] ?? state.limits[key] ?? null;
  if (key === "businesses" && typeof raw === "number") {
    return raw + Math.max(0, state.usage.business_slots);
  }
  return raw;
}

export function usedUnits(
  state: PlanLimitState,
  key: PlanLimitKey,
  options?: LimitOptions,
): number {
  if (key === "businesses") return Math.max(0, state.usage.businesses);
  if (key === "staff_seats") return Math.max(0, state.usage.staff_seats);
  if (key === "contacts") return Math.max(0, state.usage.contacts);
  if (key === "invoices_month") return Math.max(0, state.usage.invoices_month);
  if (key === "find_searches_day") return Math.max(0, state.usage.find_searches_day);
  if (key === "custom_fields") {
    return Math.max(0, state.usage.custom_fields[recordTypeOf(options)] ?? 0);
  }
  if (key === "files_mb") return Math.max(0, state.usage.files_bytes);
  if (key === "emails_month") return Math.max(0, state.usage.emails_month);
  return 0;
}

export type LimitOptions = {
  /** How many items the action adds. Defaults to 1. */
  add?: number;
  /** Bytes added for files_mb. */
  bytes?: number;
  /** Which record type the custom field belongs to. */
  recordType?: CustomFieldRecordType;
  /** Day used for the Find clients daily count (YYYY-MM-DD). */
  day?: string;
};

export type PlanUpgrade = {
  plan: PlanCode;
  label: string;
};

export type LimitCheck = {
  key: PlanLimitKey;
  recordType?: CustomFieldRecordType;
  allowed: boolean;
  plan: PlanCode;
  planLabel: string;
  limit: LimitValue;
  used: number;
  adding: number;
  remaining: number | null;
  refusal: string | null;
  upgrade: PlanUpgrade | null;
};

function upgradeClause(
  state: PlanLimitState,
  key: PlanLimitKey,
  options?: LimitOptions,
): string {
  const next = nextPlan(state.plan);
  if (!next) return "contact pr-axis to raise it";
  const nextLabel = planLabel(next);
  const nextLimit = state.plans[next]?.limits[key] ?? null;
  const currentLimit = state.plans[state.plan]?.limits[key] ?? null;
  if (nextLimit === "unlimited") {
    return `upgrade to ${nextLabel} for unlimited ${formatLimitWithUnit(0, key, options).replace(/^0\s+/, "")}`;
  }
  if (typeof nextLimit === "number") {
    if (typeof currentLimit === "number" && nextLimit <= currentLimit) {
      return "contact pr-axis to raise it";
    }
    const extra = key === "businesses" ? " or add a slot" : "";
    return `upgrade to ${nextLabel} for ${formatLimitWithUnit(nextLimit, key, options)}${extra}`;
  }
  return `upgrade to ${nextLabel}`;
}

function limitName(key: PlanLimitKey, options?: LimitOptions): string {
  return formatLimitWithUnit(1, key, options).replace(/^1\s+/, "");
}

function refusalLine(
  state: PlanLimitState,
  key: PlanLimitKey,
  limit: number,
  used: number,
  options?: LimitOptions,
): string {
  const plan = planLabel(state.plan);
  const limitText = formatLimitWithUnit(limit, key, options);
  const clause = upgradeClause(state, key, options);
  if (key === "files_mb") {
    const usedMb = Math.ceil(used / MB);
    if (usedMb > limit) {
      return `You have ${formatLimitWithUnit(usedMb, key, options)} on ${plan}, more than the ${limitText} included; ${clause}.`;
    }
    if (used >= limit * MB) {
      return `You have used all ${limitText} on ${plan}; ${clause}.`;
    }
    return `You have ${usedMb} of ${limitText} used on ${plan}; ${clause}.`;
  }
  if (used > limit) {
    return `You have ${formatLimitWithUnit(used, key, options)} on ${plan}, more than the ${limitText} included; ${clause}.`;
  }
  if (used >= limit) {
    return `You have used all ${limitText} on ${plan}; ${clause}.`;
  }
  return `You have ${formatCount(used)} of ${limitText} used on ${plan}; ${clause}.`;
}

/** Answer: what is the limit, how much is used, and may this add happen. */
export function checkLimit(
  state: PlanLimitState,
  key: PlanLimitKey,
  options: LimitOptions = {},
): LimitCheck {
  const plan = state.plan;
  const planText = planLabel(plan);
  const upgrade = nextPlan(plan);
  const upgradeModel = upgrade ? { plan: upgrade, label: planLabel(upgrade) } : null;
  const base = {
    key,
    ...(key === "custom_fields" ? { recordType: recordTypeOf(options) } : {}),
    plan,
    planLabel: planText,
    upgrade: upgradeModel,
  };

  const limit = effectiveLimit(state, key);
  if (limit === null) {
    return {
      ...base,
      allowed: false,
      limit: null,
      used: 0,
      adding: 0,
      remaining: null,
      refusal: `The ${limitName(key, options)} limit is not set on ${planText}; contact pr-axis.`,
    };
  }
  if (limit === "unlimited") {
    const used = key === "files_mb" ? Math.ceil(usedUnits(state, key, options) / MB) : usedUnits(state, key, options);
    return {
      ...base,
      allowed: true,
      limit,
      used,
      adding: 0,
      remaining: null,
      refusal: null,
    };
  }

  if (key === "find_search_rows") {
    const adding = Math.max(0, options.add ?? 0);
    const allowed = adding <= limit;
    return {
      ...base,
      allowed,
      limit,
      used: 0,
      adding,
      remaining: limit,
      refusal: allowed
        ? null
        : `This search shows up to ${formatLimitWithUnit(limit, key, options)} on ${planText}; ${upgradeClause(state, key, options)}.`,
    };
  }

  if (key === "files_mb") {
    const usedBytes = usedUnits(state, key, options);
    const addingBytes = Math.max(0, options.bytes ?? 0);
    const capBytes = limit * MB;
    const allowed = usedBytes + addingBytes <= capBytes;
    const used = Math.ceil(usedBytes / MB);
    const adding = Math.ceil(addingBytes / MB);
    const remaining = Math.max(0, Math.floor((capBytes - usedBytes) / MB));
    return {
      ...base,
      allowed,
      limit,
      used,
      adding,
      remaining,
      refusal: allowed ? null : refusalLine(state, key, limit, usedBytes, options),
    };
  }

  const used = usedUnits(state, key, options);
  const adding = Math.max(0, options.add ?? 1);
  const allowed = used + adding <= limit;
  return {
    ...base,
    allowed,
    limit,
    used,
    adding,
    remaining: Math.max(0, limit - used),
    refusal: allowed ? null : refusalLine(state, key, limit, used, options),
  };
}

export type PlanLimitTone = "quiet" | "full";

export type PlanLimitLineModel = {
  key: PlanLimitKey;
  recordType?: CustomFieldRecordType;
  tone: PlanLimitTone;
  text: string;
  showUpgrade: boolean;
  upgradePlan: PlanCode | null;
  upgradeLabel: string | null;
};

/**
 * The shared line for a count. Quiet at 80% ("180 of 200 contacts used") and
 * full with an upgrade press at the limit. Unlimited or unset reads as null.
 */
export function planLimitLine(
  state: PlanLimitState,
  key: PlanLimitKey,
  options?: LimitOptions,
): PlanLimitLineModel | null {
  const limit = effectiveLimit(state, key);
  if (limit === null || limit === "unlimited" || key === "find_search_rows") return null;

  if (key === "files_mb") {
    const usedBytes = usedUnits(state, key, options);
    const capBytes = limit * MB;
    const full = usedBytes >= capBytes;
    const warning = usedBytes * 5 >= capBytes * 4;
    if (!full && !warning) return null;
    const next = nextPlan(state.plan);
    const record = options?.recordType;
    if (full) {
      return {
        key,
        ...(record ? { recordType: record } : {}),
        tone: "full",
        text: refusalLine(state, key, limit, usedBytes, options),
        showUpgrade: next !== null,
        upgradePlan: next,
        upgradeLabel: next ? "Upgrade" : null,
      };
    }
    return {
      key,
      ...(record ? { recordType: record } : {}),
      tone: "quiet",
      text: `${formatCount(Math.ceil(usedBytes / MB))} of ${formatLimitWithUnit(limit, key, options)} used`,
      showUpgrade: false,
      upgradePlan: null,
      upgradeLabel: null,
    };
  }

  const used = usedUnits(state, key, options);
  const full = used >= limit;
  const warning = used * 5 >= limit * 4;
  if (!full && !warning) return null;
  const record = options?.recordType;
  if (full) {
    const next = nextPlan(state.plan);
    return {
      key,
      ...(record ? { recordType: record } : {}),
      tone: "full",
      text: refusalLine(state, key, limit, used, options),
      showUpgrade: next !== null,
      upgradePlan: next,
      upgradeLabel: next ? "Upgrade" : null,
    };
  }
  return {
    key,
    ...(record ? { recordType: record } : {}),
    tone: "quiet",
    text: `${formatCount(used)} of ${formatLimitWithUnit(limit, key, options)} used`,
    showUpgrade: false,
    upgradePlan: null,
    upgradeLabel: null,
  };
}

export type FeatureCheck = {
  key: PlanFeatureKey;
  allowed: boolean;
  plan: PlanCode;
  planLabel: string;
  value: FeatureValue;
  refusal: string | null;
  upgrade: PlanUpgrade | null;
};

/** Answer: may this feature be used on the plan, and what fixes a refusal. */
export function checkFeature(state: PlanLimitState, feature: PlanFeatureKey): FeatureCheck {
  const plan = state.plan;
  const planText = planLabel(plan);
  const value = state.plans[plan]?.features[feature] ?? state.features[feature] ?? null;
  const next = nextPlan(plan);
  const upgrade = next ? { plan: next, label: planLabel(next) } : null;
  const base = { key: feature, plan, planLabel: planText, value, upgrade };

  if (value === null) {
    return {
      ...base,
      allowed: false,
      refusal: `The ${FEATURE_LABEL[feature]} setting is not set on ${planText}; contact pr-axis.`,
    };
  }
  if (value) {
    return { ...base, allowed: true, refusal: null };
  }

  const nextValue = next ? state.plans[next]?.features[feature] ?? null : null;
  let clause: string;
  if (!next) clause = "contact pr-axis";
  else if (nextValue === true) clause = `upgrade to ${planLabel(next)} to use it`;
  else clause = `upgrade to ${planLabel(next)} or contact pr-axis`;
  return {
    ...base,
    allowed: false,
    refusal: `${FEATURE_LABEL[feature]} is not included in ${planText}; ${clause}.`,
  };
}
