import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import { onboardingLink } from "@/lib/onboarding";
import { createTenantWithOnboarding, type OnboardingInviteView } from "./onboarding";
import { query, type Result } from "./result";
import type { Tenant } from "./types";

type Actor = { actorId: string; actorRole: string };

/** `slug-copy`, then `slug-copy-2` and up, so two duplicates never collide. */
async function availableSlug(admin: SupabaseClient, slug: string): Promise<Result<string>> {
  const base = `${slug}-copy`.slice(0, 90);
  for (let attempt = 1; attempt <= 20; attempt += 1) {
    const candidate = attempt === 1 ? base : `${base}-${attempt}`;
    const taken = await query<{ id: string } | null>(
      () => admin.from("tenants").select("id").eq("slug", candidate).maybeSingle<{ id: string }>(),
      "CRM_VALIDATION_FAILED",
    );
    if (!taken.ok) return taken;
    if (!taken.data) return { ok: true, data: candidate };
  }
  return {
    ok: false,
    error: new AppError("CRM_VALIDATION_FAILED", {
      detail: { field: "slug", reason: "No free slug was found for the copy." },
    }),
  };
}

/**
 * Creates a new tenant in Onboarding with the source tenant's setup: modules,
 * message copy, business hours, theme, mode and brand color. Contacts,
 * messages, appointments, forms and credentials are not copied.
 */
export async function duplicateTenantSetup(
  admin: SupabaseClient,
  tenantId: string,
  actor: Actor,
): Promise<Result<{ tenant: Tenant; link: string; invite: OnboardingInviteView }>> {
  const source = await query<Tenant | null>(
    () => admin.from("tenants").select("*").eq("id", tenantId).maybeSingle<Tenant>(),
    "CRM_TENANT_NOT_FOUND",
  );
  if (!source.ok) return source;
  const origin = source.data;
  if (!origin) return { ok: false, error: new AppError("CRM_TENANT_NOT_FOUND") };

  const slug = await availableSlug(admin, origin.slug);
  if (!slug.ok) return slug;

  const created = await createTenantWithOnboarding(
    admin,
    {
      businessName: origin.business_name,
      slug: slug.data,
      businessAddress: origin.business_address,
      timezone: origin.timezone,
      contactName: origin.contact_name ?? origin.business_name,
      contactEmail: origin.contact_email ?? "",
      contactPhone: origin.contact_phone ?? "",
      plan: origin.plan,
      provider: origin.provider,
      phoneNumber: null,
    },
    actor,
  );
  if (!created.ok) return created;

  const newTenantId = created.data.tenant.id;

  const [modules, copy, settings] = await Promise.all([
    query<Array<{ module_id: string; enabled: boolean; config: Record<string, unknown> }>>(
      () =>
        admin
          .from("tenant_modules")
          .select("module_id, enabled, config")
          .eq("tenant_id", tenantId),
      "CRM_VALIDATION_FAILED",
    ),
    query<{ data: Record<string, unknown> } | null>(
      () =>
        admin
          .from("onboarding_progress")
          .select("data")
          .eq("tenant_id", tenantId)
          .eq("step", "services")
          .maybeSingle<{ data: Record<string, unknown> }>(),
      "CRM_VALIDATION_FAILED",
    ),
    query<null>(async () => {
      const { error } = await admin
        .from("tenants")
        .update({
          business_hours: origin.business_hours,
          theme: origin.theme,
          mode: origin.mode,
          brand_color: origin.brand_color,
        })
        .eq("id", newTenantId);
      return { data: null, error };
    }, "CRM_VALIDATION_FAILED"),
  ]);

  if (!modules.ok) return modules;
  if (!copy.ok) return copy;
  if (!settings.ok) return settings;

  if (modules.data.length > 0) {
    const savedModules = await query<null>(async () => {
      const { error } = await admin.from("tenant_modules").upsert(
        modules.data.map((row) => ({
          tenant_id: newTenantId,
          module_id: row.module_id,
          enabled: row.enabled,
          config: row.config,
          enabled_at: row.enabled ? new Date().toISOString() : null,
        })),
        { onConflict: "tenant_id,module_id" },
      );
      return { data: null, error };
    }, "CRM_VALIDATION_FAILED");
    if (!savedModules.ok) return savedModules;
  }

  if (copy.data && Object.keys(copy.data.data).length > 0) {
    const savedCopy = await query<null>(async () => {
      const { error } = await admin.from("onboarding_progress").upsert(
        {
          tenant_id: newTenantId,
          step: "services",
          data: copy.data?.data ?? {},
          completed_at: null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "tenant_id,step" },
      );
      return { data: null, error };
    }, "CRM_VALIDATION_FAILED");
    if (!savedCopy.ok) return savedCopy;
  }

  return {
    ok: true,
    data: {
      tenant: created.data.tenant,
      link: onboardingLink(created.data.tenant.slug),
      invite: created.data.invite,
    },
  };
}
