import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import { recordAudit } from "./audit";
import { query, type Result } from "./result";
import type { Tenant } from "./types";

export const AUTO_ACTIVATED_ACTION = "tenant.auto_activated";
export const REVIEWED_ACTION = "tenant.reviewed";

type Actor = { actorId: string; actorRole: string };

export type TenantReviewState = { autoActivated: boolean; reviewed: boolean };

export async function getTenantReviewState(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<Result<TenantReviewState>> {
  const markers = await query<Array<{ action: string }>>(() =>
    supabase
      .from("audit_log")
      .select("action")
      .eq("tenant_id", tenantId)
      .in("action", [AUTO_ACTIVATED_ACTION, REVIEWED_ACTION]),
  );
  if (!markers.ok) return markers;

  return {
    ok: true,
    data: {
      autoActivated: markers.data.some((row) => row.action === AUTO_ACTIVATED_ACTION),
      reviewed: markers.data.some((row) => row.action === REVIEWED_ACTION),
    },
  };
}

/**
 * Records that an admin reviewed a client that activated itself. The marker is
 * the audit row itself, so a retry after a recorded review adds nothing.
 */
export async function markTenantReviewed(
  admin: SupabaseClient,
  tenantId: string,
  actor: Actor,
): Promise<Result<Tenant>> {
  const current = await query<Tenant | null>(() =>
    admin.from("tenants").select("*").eq("id", tenantId).maybeSingle<Tenant>(),
  );
  if (!current.ok) return current;
  if (!current.data) throw new AppError("CRM_TENANT_NOT_FOUND");

  const review = await getTenantReviewState(admin, tenantId);
  if (!review.ok) return review;
  if (current.data.status !== "active" || !review.data.autoActivated) {
    throw new AppError("CRM_VALIDATION_FAILED", {
      detail: {
        field: "status",
        reason:
          "Only an active client that activated itself through onboarding needs this review.",
      },
    });
  }
  if (review.data.reviewed) return { ok: true, data: current.data };

  const audited = await recordAudit({
    tenantId,
    actorId: actor.actorId,
    actorRole: actor.actorRole,
    action: REVIEWED_ACTION,
    targetType: "tenant",
    targetId: tenantId,
  });
  if (!audited.ok) return { ok: false, error: audited.error };

  return { ok: true, data: current.data };
}
