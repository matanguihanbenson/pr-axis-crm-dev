import "server-only";

import { AppError } from "@/lib/errors";
import { bookingPageLink } from "@/lib/onboarding";
import { recordAuditOrThrow } from "./audit";
import { query, type Result } from "./result";
import { getAdminSupabase } from "@/lib/supabase/admin";

export type BookingLinkView = {
  active: boolean;
  url: string;
};

type TenantLinkRow = {
  booking_token: string | null;
  booking_link_active: boolean | null;
};

function toView(row: TenantLinkRow): Result<BookingLinkView> {
  if (!row.booking_token) {
    return {
      ok: false,
      error: new AppError("CRM_TENANT_NOT_FOUND", { detail: { reason: "missing_booking_token" } }),
    };
  }
  return {
    ok: true,
    data: { active: row.booking_link_active !== false, url: bookingPageLink(row.booking_token) },
  };
}

export async function readBookingLink(tenantId: string): Promise<Result<BookingLinkView>> {
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: new AppError("CRM_CONFIG_MISSING") };

  const row = await query<TenantLinkRow | null>(
    () =>
      admin
        .from("tenants")
        .select("booking_token, booking_link_active")
        .eq("id", tenantId)
        .is("deleted_at", null)
        .maybeSingle<TenantLinkRow>(),
    "CRM_TENANT_NOT_FOUND",
  );
  if (!row.ok) return row;
  if (!row.data) {
    return {
      ok: false,
      error: new AppError("CRM_TENANT_NOT_FOUND", { detail: { reason: "tenant_not_found" } }),
    };
  }
  return toView(row.data);
}

export async function saveBookingLinkActive(
  tenantId: string,
  active: boolean,
  actor: { actorId: string; actorRole: string },
): Promise<Result<BookingLinkView>> {
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: new AppError("CRM_CONFIG_MISSING") };

  const saved = await query<TenantLinkRow>(
    () =>
      admin
        .from("tenants")
        .update({ booking_link_active: active })
        .eq("id", tenantId)
        .is("deleted_at", null)
        .select("booking_token, booking_link_active")
        .single<TenantLinkRow>(),
    "CRM_SETTINGS_SAVE_FAILED",
  );
  if (!saved.ok) return saved;

  await recordAuditOrThrow({
    tenantId,
    actorId: actor.actorId,
    actorRole: actor.actorRole,
    action: "tenant.booking_link_toggled",
    targetType: "tenant",
    targetId: tenantId,
    detail: { active },
  });

  return toView(saved.data);
}
