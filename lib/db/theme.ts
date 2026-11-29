import type { SupabaseClient } from "@supabase/supabase-js";
import {
  defaultMode,
  defaultTheme,
  type ModeId,
  type ThemeId,
} from "@/lib/themes";
import { AppError } from "@/lib/errors";
import { mapSqlAuditFailure, recordAuditOrLog } from "./audit";
import { query, type Result } from "./result";

export type Appearance = { theme: ThemeId; mode: ModeId };

export type AppearanceInput = { theme?: ThemeId; mode?: ModeId };

export async function getTenantTheme(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<Result<Appearance>> {
  const result = await query<Appearance | null>(() =>
    supabase.from("tenants").select("theme, mode").eq("id", tenantId).maybeSingle<Appearance>(),
  );

  if (!result.ok) return result;
  if (!result.data) {
    return {
      ok: false,
      error: new AppError("CRM_TENANT_NOT_FOUND", { detail: { tenantId } }),
    };
  }

  return { ok: true, data: result.data };
}

/** The tenant's own view. RLS and the function's role check decide who may. */
export async function setTenantTheme(
  supabase: SupabaseClient,
  tenantId: string,
  input: AppearanceInput,
): Promise<Result<Appearance>> {
  const result = await query<Array<Appearance>>(() =>
    supabase.rpc("set_tenant_theme", {
      p_tenant_id: tenantId,
      p_theme: input.theme ?? null,
      p_mode: input.mode ?? null,
    }),
    "CRM_APPEARANCE_SAVE_FAILED",
  );

  if (!result.ok) return mapSqlAuditFailure(result, tenantId);

  const saved = result.data?.[0];
  if (!saved) {
    return {
      ok: false,
      error: new AppError("CRM_APPEARANCE_SAVE_FAILED", {
        detail: { reason: "The tenant theme function returned no row", tenantId },
      }),
    };
  }

  return { ok: true, data: saved };
}

export async function getAdminTheme(
  supabase: SupabaseClient,
  adminId: string,
): Promise<Result<Appearance>> {
  const result = await query<{ theme: ThemeId | null; mode: ModeId | null } | null>(() =>
    supabase
      .from("profiles")
      .select("theme, mode")
      .eq("id", adminId)
      .maybeSingle<{ theme: ThemeId | null; mode: ModeId | null }>(),
  );

  if (!result.ok) return result;
  if (!result.data) {
    return {
      ok: false,
      error: new AppError("CRM_UNAUTHORIZED", {
        detail: { reason: "No profile for this admin", adminId },
      }),
    };
  }

  return {
    ok: true,
    data: {
      theme: result.data.theme ?? defaultTheme,
      mode: result.data.mode ?? defaultMode,
    },
  };
}

/** The admin's own view. RLS limits the update to their own profile row. */
export async function setAdminTheme(
  supabase: SupabaseClient,
  admin: { id: string; role: string },
  input: AppearanceInput,
): Promise<Result<Appearance>> {
  const patch: Record<string, string> = { updated_at: new Date().toISOString() };
  if (input.theme) patch.theme = input.theme;
  if (input.mode) patch.mode = input.mode;

  const result = await query<Appearance | null>(() =>
    supabase
      .from("profiles")
      .update(patch)
      .eq("id", admin.id)
      .select("theme, mode")
      .maybeSingle<Appearance>(),
    "CRM_APPEARANCE_SAVE_FAILED",
  );

  if (!result.ok) return result;
  if (!result.data) {
    return {
      ok: false,
      error: new AppError("CRM_UNAUTHORIZED", {
        detail: { reason: "The admin profile was not updated", adminId: admin.id },
      }),
    };
  }

  const audited = await recordAuditOrLog(supabase, {
    actorId: admin.id,
    actorRole: admin.role,
    action: "admin.theme_updated",
    targetType: "profile",
    targetId: admin.id,
    detail: { theme: result.data.theme, mode: result.data.mode },
  });
  if (!audited.ok) return audited;

  return { ok: true, data: result.data };
}
