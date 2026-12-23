import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError, userMessage, type ErrorCode } from "@/lib/errors";
import { logHealthEvent } from "@/lib/errors/log";
import { query, type Result } from "@/lib/db/result";
import { workflowRunAllowed } from "@/lib/workflows";

/**
 * The outbound cap (T-105). The database holds the counters and applies the
 * checks in one order, so every instance shares one budget. This module maps
 * the refusal to one health event and one plain sentence, and never throws:
 * a send that cannot be counted is refused, not allowed.
 */

export type MailCap = "plan" | "minute" | "tenant_day" | "global_day";

export type MailRefusalReason =
  | MailCap
  | "paused_tenant"
  | "paused_global"
  | "paused_workflow"
  | "config"
  | "unknown_tenant"
  | "store";

export type MailSendDecision =
  | { allowed: true; ledgerId: number; warned: boolean }
  | { allowed: false; reason: MailRefusalReason; message: string };

export type MailSpend = {
  tenantTodayMicros: number;
  tenantMonthMicros: number;
  allTodayMicros: number;
  allMonthMicros: number;
};

type ReserveRow = {
  allowed: boolean;
  reason: string | null;
  used_minute: number;
  used_tenant_day: number;
  used_global_day: number;
  ledger_id: number | null;
  warned: boolean | null;
};

type SpendRow = {
  tenant_today_micros: number;
  tenant_month_micros: number;
  all_today_micros: number;
  all_month_micros: number;
};

const CAP_CODES: Record<MailCap, ErrorCode> = {
  plan: "CRM_MAIL_OVER_PLAN",
  minute: "CRM_MAIL_OVER_PLAN",
  tenant_day: "CRM_MAIL_OVER_PLAN",
  global_day: "CRM_MAIL_OVER_PLAN",
};

const WORKFLOW_OFF_MESSAGE =
  "This workflow is off. Nothing was sent. Turn its switch on, then run it again.";

function refusalCode(reason: MailRefusalReason): ErrorCode {
  if (
    reason === "paused_tenant" ||
    reason === "paused_global" ||
    reason === "paused_workflow"
  ) {
    return "CRM_MAIL_PAUSED";
  }
  if (reason === "config" || reason === "store" || reason === "unknown_tenant") {
    return "CRM_MAIL_LIMIT_FAILED";
  }
  return CAP_CODES[reason];
}

function isCap(value: string | null): value is MailCap {
  return value === "plan" || value === "minute" || value === "tenant_day" || value === "global_day";
}

function refusal(reason: MailRefusalReason): { allowed: false; reason: MailRefusalReason; message: string } {
  return { allowed: false, reason, message: userMessage(refusalCode(reason)) };
}

export async function reserveMailSend(
  admin: SupabaseClient,
  tenantId: string,
  costMicros?: number,
  workflowId?: string | null,
): Promise<MailSendDecision> {
  if (workflowId) {
    let tenant: { workflows_paused?: unknown; workflow_switches?: unknown } | null = null;
    let tenantError: string | null = null;
    try {
      const result = await admin
        .from("tenants")
        .select("workflows_paused, workflow_switches")
        .eq("id", tenantId)
        .maybeSingle<{ workflows_paused?: unknown; workflow_switches?: unknown }>();
      if (result.error) tenantError = result.error.message;
      else tenant = result.data;
    } catch (cause) {
      tenantError = cause instanceof Error ? cause.message : String(cause);
    }
    if (tenantError || !tenant) {
      await logHealthEvent(
        admin,
        new AppError("CRM_MAIL_LIMIT_FAILED", {
          detail: {
            stage: "mail-reserve-workflow",
            tenantId,
            workflowId,
            thrown: tenantError ?? "tenant not found",
          },
        }),
        { tenantId, module: "mail" },
      );
      return refusal("store");
    }
    if (!workflowRunAllowed(tenant, workflowId)) {
      if (tenant.workflows_paused === true) return refusal("paused_tenant");
      return {
        allowed: false,
        reason: "paused_workflow",
        message: WORKFLOW_OFF_MESSAGE,
      };
    }
  }

  let row: ReserveRow | null = null;
  let thrown: string | null = null;

  try {
    const { data, error } = await admin
      .rpc("reserve_mail_send", {
        p_tenant_id: tenantId,
        p_cost_micros: costMicros ?? null,
      })
      .single<ReserveRow>();
    if (error) thrown = error.message;
    else row = data;
  } catch (cause) {
    thrown = cause instanceof Error ? cause.message : String(cause);
  }

  if (!row) {
    await logHealthEvent(
      admin,
      new AppError("CRM_MAIL_LIMIT_FAILED", {
        detail: { stage: "mail-reserve", tenantId, thrown: thrown ?? "no row returned" },
      }),
      { tenantId, module: "mail" },
    );
    return refusal("store");
  }

  if (row.allowed) {
    return {
      allowed: true,
      ledgerId: Number(row.ledger_id),
      warned: row.warned === true,
    };
  }

  const known = row.reason;
  const reason: MailRefusalReason = isCap(known)
    ? known
    : known === "paused_tenant" ||
        known === "paused_global" ||
        known === "unknown_tenant" ||
        known === "config"
      ? known
      : "config";

  await logHealthEvent(
    admin,
    new AppError(refusalCode(reason), {
      detail: {
        stage: "mail-reserve",
        cap: row.reason,
        usedMinute: row.used_minute,
        usedTenantDay: row.used_tenant_day,
        usedGlobalDay: row.used_global_day,
      },
    }),
    { tenantId, module: "mail" },
  );

  return refusal(reason);
}

/**
 * Give a reservation back when the message never left. The row is deleted, so
 * the cap and the spend are not charged for a failed provider call.
 */
export async function releaseMailSend(
  admin: SupabaseClient,
  ledgerId: number,
): Promise<Result<true>> {
  const released = await query<{ id: number }[]>(() =>
    admin.from("mail_send_ledger").delete().eq("id", ledgerId).select("id"),
  );
  if (!released.ok) return released;
  return { ok: true, data: true };
}

export async function readMailSpend(
  admin: SupabaseClient,
  tenantId: string,
): Promise<Result<MailSpend>> {
  const result = await query<SpendRow>(() =>
    admin
      .rpc("mail_spend_report", { p_tenant_id: tenantId })
      .single<SpendRow>(),
  );
  if (!result.ok) return result;

  return {
    ok: true,
    data: {
      tenantTodayMicros: Number(result.data.tenant_today_micros),
      tenantMonthMicros: Number(result.data.tenant_month_micros),
      allTodayMicros: Number(result.data.all_today_micros),
      allMonthMicros: Number(result.data.all_month_micros),
    },
  };
}
