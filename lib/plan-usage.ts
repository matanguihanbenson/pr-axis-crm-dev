import { dollarsFromCents } from "@/lib/business-words";
import {
  effectiveLimit,
  formatCount,
  nextPlan,
  planLimitLine,
  usedUnits,
  type CustomFieldRecordType,
  type PlanLimitKey,
  type PlanLimitLineModel,
  type PlanLimitState,
} from "@/lib/limits";
import { PLAN_LABEL } from "@/lib/plans";
import type { PaymentCatalog } from "@/lib/payments/words";

const MB = 1024 * 1024;
const CUSTOM_FIELD_TYPES: readonly CustomFieldRecordType[] = ["person", "company", "deal"];

export const PLAN_USAGE_ROWS: ReadonlyArray<{ key: PlanLimitKey; label: string }> = [
  { key: "businesses", label: "Businesses" },
  { key: "staff_seats", label: "Team seats" },
  { key: "contacts", label: "Contacts" },
  { key: "custom_fields", label: "Custom fields" },
  { key: "invoices_month", label: "Invoices a month" },
  { key: "find_searches_day", label: "Searches a day" },
  { key: "files_mb", label: "Files storage" },
  { key: "emails_month", label: "Emails a month" },
];

export type PlanUsageRow = {
  key: PlanLimitKey;
  label: string;
  value: string;
  line: PlanLimitLineModel | null;
};

export type PlanUsageModel = {
  planName: string;
  nextPlan: string | null;
  rows: PlanUsageRow[];
};

function fileSize(mb: number): string {
  if (mb >= 1024 && mb % 1024 === 0) return `${formatCount(mb / 1024)} GB`;
  return `${formatCount(mb)} MB`;
}

function worstCustomFieldType(state: PlanLimitState): {
  recordType: CustomFieldRecordType;
  used: number;
} {
  let worst = {
    recordType: CUSTOM_FIELD_TYPES[0] ?? "person",
    used: state.usage.custom_fields[CUSTOM_FIELD_TYPES[0] ?? "person"] ?? 0,
  };
  for (const recordType of CUSTOM_FIELD_TYPES) {
    const used = state.usage.custom_fields[recordType] ?? 0;
    if (used > worst.used) worst = { recordType, used };
  }
  return worst;
}

function nextPlanSentence(
  state: PlanLimitState,
  catalog: PaymentCatalog | null,
): string | null {
  const next = nextPlan(state.plan);
  if (!next) return null;
  const name = PLAN_LABEL[next];
  const priceCents = catalog?.plans[next]?.priceCents ?? null;
  if (priceCents === null) return `Next plan: ${name}. Price is not set.`;
  return `Next plan: ${name}, ${dollarsFromCents(priceCents)} a month per account.`;
}

export function buildPlanUsageModel(
  state: PlanLimitState,
  catalog: PaymentCatalog | null,
): PlanUsageModel {
  const rows = PLAN_USAGE_ROWS.map<PlanUsageRow>((definition) => {
    const limit = effectiveLimit(state, definition.key);

    if (definition.key === "custom_fields") {
      const worst = worstCustomFieldType(state);
      const value =
        limit === null
          ? "Not set"
          : limit === "unlimited"
            ? "Unlimited"
            : `${formatCount(worst.used)} of ${formatCount(limit)} per record type`;
      return {
        key: definition.key,
        label: definition.label,
        value,
        line: planLimitLine(state, definition.key, { recordType: worst.recordType }),
      };
    }

    const used =
      definition.key === "files_mb"
        ? Math.ceil(usedUnits(state, definition.key) / MB)
        : usedUnits(state, definition.key);
    const value =
      limit === null
        ? "Not set"
        : limit === "unlimited"
          ? "Unlimited"
          : definition.key === "files_mb"
            ? `${fileSize(used)} of ${fileSize(limit)}`
            : `${formatCount(used)} of ${formatCount(limit)}`;

    return {
      key: definition.key,
      label: definition.label,
      value,
      line: planLimitLine(state, definition.key),
    };
  });

  return {
    planName: PLAN_LABEL[state.plan],
    nextPlan: nextPlanSentence(state, catalog),
    rows,
  };
}
