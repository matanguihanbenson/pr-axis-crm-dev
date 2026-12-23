import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { SessionContext } from "@/lib/auth/session";
import type { ActivityAction, ActivityTargetType } from "@/lib/activity";
import { AppError } from "@/lib/errors";
import { logHealthEvent } from "@/lib/errors/log";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { emitWebhookEvent } from "@/lib/webhooks-queue";
import { query, type Result } from "./result";

export type ActivityActor = {
  userId: string | null;
  name: string;
};

/** A background job or cron wrote the change. */
export const AUTOMATIC_ACTOR: ActivityActor = { userId: null, name: "Automatic" };

/** The change came through one of the business's public links. */
export const CLIENT_LINK_ACTOR: ActivityActor = { userId: null, name: "Client link" };

/** The signed-in person, with the name they have at the time of the action. */
export function userActor(
  session: Pick<SessionContext, "userId" | "email" | "profile">,
): ActivityActor {
  const name = session.profile?.full_name?.trim() || session.email?.trim() || "Team member";
  return { userId: session.userId, name };
}

export type ActivityRecordInput = {
  tenantId: string;
  actor: ActivityActor;
  action: ActivityAction;
  targetType: ActivityTargetType;
  targetLabel: string;
  /** The record the row is about, sent to webhooks as record_id. */
  targetId?: string | null;
  reason?: string | null;
};

export type ActivityEntry = {
  id: string;
  tenant_id: string;
  actor_user_id: string | null;
  actor_name: string;
  action: ActivityAction;
  target_type: ActivityTargetType;
  target_label: string;
  target_id: string | null;
  reason: string | null;
  created_at: string;
};

async function reportActivityFailure(
  input: ActivityRecordInput,
  error: AppError,
  admin: SupabaseClient | null,
): Promise<void> {
  try {
    await logHealthEvent(admin, error, { tenantId: input.tenantId, module: "activity" });
  } catch {
    // A failed log write or health event must never fail the action.
  }
}

/**
 * Record one owner-visible activity row. This runs in the same request as the
 * action, uses the service role, and never throws: a failed write logs a health
 * event and the action still finishes.
 */
export async function recordActivity(input: ActivityRecordInput): Promise<void> {
  const admin = getAdminSupabase();
  if (!admin) {
    await reportActivityFailure(
      input,
      new AppError("CRM_CONFIG_MISSING", {
        detail: { stage: "activity-log", reason: "missing_service_role" },
        module: "activity",
      }),
      null,
    );
    return;
  }

  try {
    // Service-role insert: the action's business is named by the server session or link, and only the Owner reads it back.
    const { data: row, error } = await admin
      .from("activity_log")
      .insert({
      tenant_id: input.tenantId,
      actor_user_id: input.actor.userId,
      actor_name: input.actor.name,
      action: input.action,
      target_type: input.targetType,
      target_label: input.targetLabel.slice(0, 240),
      target_id: input.targetId ?? null,
        reason: input.reason?.trim().slice(0, 240) || null,
      })
      .select("id")
      .maybeSingle<{ id: string }>();
    if (error) {
      await reportActivityFailure(
        input,
        new AppError("CRM_DATA_FAILED", {
          detail: { stage: "activity-log", action: input.action, reason: "insert_failed" },
          module: "activity",
        }),
        admin,
      );
      return;
    }

    // The activity row is the business event a webhook sends, so the queue is
    // filled here once instead of at every call site. Its own id is the
    // occurrence, so two payments on one invoice are two events.
    await emitWebhookEvent(admin, {
      tenantId: input.tenantId,
      event: input.action,
      recordId: input.targetId ?? null,
      occurrenceId: row?.id ?? null,
      data: {
        actor: input.actor.name,
        target_type: input.targetType,
        target_label: input.targetLabel.slice(0, 240),
      },
    });
  } catch (cause) {
    await reportActivityFailure(
      input,
      new AppError("CRM_DATA_FAILED", {
        detail: {
          stage: "activity-log",
          action: input.action,
          reason: cause instanceof Error ? "write_failed" : "unknown",
        },
        module: "activity",
      }),
      admin,
    );
  }
}

/** One page of this business's activity, newest first, with a next-page flag. */
export async function listActivityPage(
  supabase: SupabaseClient,
  tenantId: string,
  limit: number,
): Promise<Result<{ rows: ActivityEntry[]; hasMore: boolean }>> {
  const pageSize = Math.max(1, Math.floor(limit));
  const result = await query<ActivityEntry[]>(() =>
    supabase
      .from("activity_log")
      .select(
        "id, tenant_id, actor_user_id, actor_name, action, target_type, target_label, target_id, reason, created_at",
      )
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(pageSize + 1),
  );
  if (!result.ok) return result;
  return {
    ok: true,
    data: {
      rows: result.data.slice(0, pageSize),
      hasMore: result.data.length > pageSize,
    },
  };
}

/** The invoice number the user sees on screen, for an activity target label. */
export async function readInvoiceNumber(
  supabase: SupabaseClient,
  tenantId: string,
  invoiceId: string,
): Promise<string | null> {
  const result = await query<{ number: string } | null>(() =>
    supabase
      .from("customer_invoices")
      .select("number")
      .eq("tenant_id", tenantId)
      .eq("id", invoiceId)
      .maybeSingle<{ number: string }>(),
  );
  return result.ok && result.data ? result.data.number : null;
}

/** Remove activity rows older than the retention window. Daily cleanup only. */
export async function pruneActivityLog(
  admin: SupabaseClient,
  keepDays = 180,
): Promise<Result<number>> {
  const days = Math.max(1, Math.floor(keepDays));
  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  const removed = await query<Array<{ id: string }>>(() =>
    // Service-role prune: the daily cleanup removes expired activity across every business, so no single tenant filter fits.
    admin.from("activity_log").delete().lt("created_at", cutoff).select("id"),
  );
  if (!removed.ok) return removed;
  return { ok: true, data: removed.data.length };
}
