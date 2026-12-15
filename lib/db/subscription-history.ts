import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError, databaseErrorDetail, toAppError } from "@/lib/errors";
import type { Result } from "./result";

export const SUBSCRIPTION_HISTORY_KINDS = [
  "renewal",
  "cancellation",
  "revocation",
  "failed_retry",
  "grace_recovery",
  "store_purchase",
] as const;

export type SubscriptionHistoryKind = (typeof SUBSCRIPTION_HISTORY_KINDS)[number];

export type SubscriptionHistorySummary = {
  kind: SubscriptionHistoryKind;
  count: number;
  amounts: Record<string, number>;
  plans: Record<string, number>;
};

export type AdminSubscriptionHistory =
  | SubscriptionHistorySummary
  | {
      kind: "all";
      from: string;
      to: string;
      kinds: Record<SubscriptionHistoryKind, SubscriptionHistorySummary>;
    };

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function amountMap(value: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return out;
  for (const [currency, raw] of Object.entries(value as Record<string, unknown>)) {
    const amount = Number(raw);
    if (Number.isFinite(amount)) out[currency.toUpperCase()] = amount;
  }
  return out;
}

function countMap(value: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return out;
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    const amount = Number(raw);
    if (Number.isFinite(amount)) out[key] = Math.max(0, Math.floor(amount));
  }
  return out;
}

function normalizeSummary(value: unknown, fallbackKind: SubscriptionHistoryKind): SubscriptionHistorySummary {
  const row = record(value);
  return {
    kind:
      typeof row.kind === "string" &&
      (SUBSCRIPTION_HISTORY_KINDS as readonly string[]).includes(row.kind)
        ? (row.kind as SubscriptionHistoryKind)
        : fallbackKind,
    count: Math.max(0, Math.floor(Number(row.count ?? 0) || 0)),
    amounts: amountMap(row.amounts),
    plans: countMap(row.plans),
  };
}

/**
 * Record one lifecycle event from the signed Polar webhook path. A repeated
 * provider event key writes nothing; the database unique constraint decides.
 */
export async function recordSubscriptionHistory(
  admin: SupabaseClient,
  input: {
    tenantId: string;
    kind: SubscriptionHistoryKind;
    plan?: string | null;
    amountCents?: number | null;
    currency?: string | null;
    occurredAt?: string | null;
    provider?: "polar";
    eventKey: string;
  },
): Promise<Result<{ inserted: boolean }>> {
  try {
    const { data, error } = await admin.rpc("record_subscription_history", {
      p_tenant_id: input.tenantId,
      p_kind: input.kind,
      p_plan: input.plan ?? null,
      p_amount_cents: input.amountCents ?? null,
      p_currency: input.currency ?? null,
      p_occurred_at: input.occurredAt ?? null,
      p_provider: input.provider ?? "polar",
      p_event_key: input.eventKey,
    });
    if (error) {
      return {
        ok: false,
        error: new AppError("CRM_DATA_FAILED", { detail: databaseErrorDetail(error) }),
      };
    }
    const row = record(data);
    if (row.ok !== true) {
      return {
        ok: false,
        error: new AppError("CRM_DATA_FAILED", {
          detail: { reason: typeof row.reason === "string" ? row.reason : "refused" },
        }),
      };
    }
    return { ok: true, data: { inserted: row.inserted === true } };
  } catch (cause) {
    return { ok: false, error: toAppError(cause, "CRM_DATA_FAILED") };
  }
}

/** Admin reports read: counts and money only, never tenant names or contacts. */
export async function readAdminSubscriptionHistory(
  supabase: SupabaseClient,
  input: { kind: SubscriptionHistoryKind | "all"; from: string; to: string },
): Promise<Result<AdminSubscriptionHistory>> {
  try {
    const { data, error } = await supabase.rpc("admin_subscription_history", {
      p_kind: input.kind,
      p_from: input.from,
      p_to: input.to,
    });
    if (error) {
      return {
        ok: false,
        error: new AppError("CRM_DATA_FAILED", { detail: databaseErrorDetail(error) }),
      };
    }
    const row = record(data);
    if (input.kind === "all") {
      const rawKinds = record(row.kinds);
      const kinds = Object.fromEntries(
        SUBSCRIPTION_HISTORY_KINDS.map((kind) => [
          kind,
          normalizeSummary(rawKinds[kind], kind),
        ]),
      ) as Record<SubscriptionHistoryKind, SubscriptionHistorySummary>;
      return {
        ok: true,
        data: {
          kind: "all",
          from: typeof row.from === "string" ? row.from : input.from,
          to: typeof row.to === "string" ? row.to : input.to,
          kinds,
        },
      };
    }
    return { ok: true, data: normalizeSummary(row, input.kind) };
  } catch (cause) {
    return { ok: false, error: toAppError(cause, "CRM_DATA_FAILED") };
  }
}
