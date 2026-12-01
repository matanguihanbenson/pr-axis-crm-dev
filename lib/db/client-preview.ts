import "server-only";

import type { Tenant } from "./types";
import { AppError } from "@/lib/errors";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { query, type Result } from "./result";

export type ClientPreviewTenant = Pick<
  Tenant,
  | "id"
  | "slug"
  | "business_name"
  | "logo_url"
  | "brand_color"
  | "theme"
  | "mode"
  | "business_hours"
  | "preview_enabled"
  | "preview_token"
  | "preview_expires_at"
>;

/** The fields a client component needs; the preview token never leaves the route. */
export type ClientPreviewDisplay = Omit<
  ClientPreviewTenant,
  "preview_enabled" | "preview_token" | "preview_expires_at"
>;

export function clientPreviewDisplay(tenant: ClientPreviewTenant): ClientPreviewDisplay {
  const {
    preview_enabled: _previewEnabled,
    preview_token: _previewToken,
    preview_expires_at: _previewExpiresAt,
    ...display
  } = tenant;
  return display;
}

export async function getClientPreviewTenant(
  slug: string,
): Promise<Result<ClientPreviewTenant | null>> {
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: new AppError("CRM_CONFIG_MISSING") };

  return query<ClientPreviewTenant | null>(
    () =>
      admin
        .from("tenants")
        .select(
          "id, slug, business_name, logo_url, brand_color, theme, mode, business_hours, preview_enabled, preview_token, preview_expires_at",
        )
        .eq("slug", slug)
        .neq("status", "offboarded")
        .is("deleted_at", null)
        .maybeSingle<ClientPreviewTenant>(),
    "CRM_TENANT_NOT_FOUND",
  );
}

export async function listClientPreviewModuleIds(
  tenantId: string,
): Promise<Result<string[]>> {
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: new AppError("CRM_CONFIG_MISSING") };

  const modules = await query<Array<{ module_id: string }>>(() =>
    admin
      .from("tenant_modules")
      .select("module_id")
      .eq("tenant_id", tenantId)
      .eq("enabled", true)
      .returns<Array<{ module_id: string }>>(),
  );
  if (!modules.ok) return modules;
  return { ok: true, data: modules.data.map((row) => row.module_id) };
}

export async function listClientPreviewStageNames(tenantId: string): Promise<Result<string[]>> {
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: new AppError("CRM_CONFIG_MISSING") };

  const stages = await query<Array<{ name: string }>>(() =>
    admin
      .from("pipeline_stages")
      .select("name")
      .eq("tenant_id", tenantId)
      .order("position", { ascending: true })
      .returns<Array<{ name: string }>>(),
  );
  if (!stages.ok) return stages;
  return { ok: true, data: stages.data.map((stage) => stage.name) };
}
