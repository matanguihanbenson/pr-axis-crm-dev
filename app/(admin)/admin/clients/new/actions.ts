"use server";

import { revalidatePath } from "next/cache";
import { requireAdminContext } from "@/lib/auth/admin-context";
import { recordAuditOrThrow } from "@/lib/db/audit";
import { setTenantModulesEnabled } from "@/lib/db/modules";
import { seedTenantFeatureDefaults } from "@/lib/db/platform-modules";
import { addTenantNote } from "@/lib/db/notes";
import { createTenantWithOnboarding } from "@/lib/db/onboarding";
import { tenantSlugIsTaken } from "@/lib/db/provision";
import { AppError } from "@/lib/errors";
import type { CreateClientState } from "@/lib/forms/states";
import { MODULES, type ModuleId } from "@/lib/modules";
import { onboardingLink, reviewLink } from "@/lib/onboarding";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { toSlug } from "@/lib/utils/slug";
import { createClientSchema, firstIssue } from "@/lib/utils/validation";

const TIMEZONE_NOT_SET = "not_set";

function failure(
  error: AppError,
  fields: Record<string, string> = {},
  reason?: string,
): CreateClientState {
  const detailReason = typeof error.detail.reason === "string" ? error.detail.reason : undefined;
  return {
    status: "error",
    error: reason ?? detailReason ?? error.message,
    errorCode: error.code,
    errorDetail: error.detail,
    fields,
  };
}

function fieldErrors(issues: Array<{ path: PropertyKey[]; message: string }>) {
  const fields: Record<string, string> = {};
  for (const issue of issues) {
    fields[String(issue.path[0] ?? "form")] ??= issue.message;
  }
  return fields;
}

/**
 * Create a client for onboarding. The tenant, its invite, its review token,
 * its module switches and the admin's note are one action, because the
 * confirmation screen has to hand over all three generated values at once.
 */
export async function createClient(input: unknown): Promise<CreateClientState> {
  const parsed = createClientSchema.safeParse(input);
  if (!parsed.success) {
    return failure(
      new AppError("CRM_VALIDATION_FAILED", {
        detail: { reason: firstIssue(parsed.error) },
      }),
      fieldErrors(parsed.error.issues),
      firstIssue(parsed.error),
    );
  }

  const data = parsed.data;

  try {
    const { session } = await requireAdminContext();
    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const slug = toSlug(data.businessName);
    if (!slug) {
      return failure(
        new AppError("CRM_VALIDATION_FAILED", {
          detail: { field: "businessName", reason: "Use a name with letters or numbers." },
        }),
        { businessName: "Use a name with letters or numbers." },
      );
    }

    const taken = await tenantSlugIsTaken(admin, slug);
    if (!taken.ok) {
      return failure(taken.error, {}, "The client URL could not be checked.");
    }
    if (taken.data) {
      return failure(
        new AppError("CRM_VALIDATION_FAILED", {
          detail: { field: "businessName", reason: "That client URL is already taken." },
        }),
        {
          businessName: "That business name is already used. Add a word to tell them apart.",
        },
        "That business name is already used for another client.",
      );
    }

    const created = await createTenantWithOnboarding(
      admin,
      {
        businessName: data.businessName,
        slug,
        businessAddress: data.businessAddress === "" ? null : data.businessAddress,
        timezone:
          data.timezone === "" || data.timezone === TIMEZONE_NOT_SET ? null : data.timezone,
        contactName: data.contactName,
        contactEmail: data.contactEmail,
        contactPhone: data.contactPhone,
        plan: data.plan,
        // The provider is Plivo while it is the candidate from the platform
        // spec section 15; the form does not offer Twilio (this spec, section 3).
        provider: "plivo",
        phoneNumber: data.phoneMode === "existing" ? data.phoneNumber : null,
      },
      { actorId: session.userId, actorRole: session.profile.role },
    );

    if (!created.ok) {
      return failure(created.error, {}, "The client was not created.");
    }

    const tenant = created.data.tenant;
    const requested = new Set<ModuleId>(
      data.modules.filter((id): id is ModuleId =>
        MODULES.some((module) => module.id === id),
      ),
    );
    for (const module of MODULES) {
      if (module.alwaysOn) requested.add(module.id);
    }

    const modules = await setTenantModulesEnabled(
      admin,
      tenant.id,
      MODULES.map((module) => ({ moduleId: module.id, enabled: requested.has(module.id) })),
      session.userId,
    );
    if (!modules.ok) {
      return failure(
        modules.error,
        {},
        "The client was created, but its modules were not saved. Open the client and set them.",
      );
    }

    const features = await seedTenantFeatureDefaults(admin, tenant.id, session.userId);
    if (!features.ok) {
      return failure(
        features.error,
        {},
        "The client was created, but its feature settings were not saved. Open the client and set them.",
      );
    }

    if (data.adminNote !== "") {
      const note = await addTenantNote(admin, tenant.id, session.userId, data.adminNote);
      if (note.ok) {
        await recordAuditOrThrow({
          tenantId: tenant.id,
          actorId: session.userId,
          actorRole: session.profile.role,
          action: "tenant.note_added",
          targetType: "note",
          targetId: note.data.id,
          detail: {},
        });
      }
    }

    await recordAuditOrThrow({
      tenantId: tenant.id,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: "tenant.modules_set",
      targetType: "tenant",
      targetId: tenant.id,
      detail: { modules: [...requested] },
    });

    revalidatePath("/admin/clients");
    revalidatePath(`/admin/clients/${tenant.id}`);
    revalidatePath("/admin");

    return {
      status: "created",
      tenantId: tenant.id,
      tenantName: tenant.business_name,
      onboardingLink: onboardingLink(tenant.slug),
      accessCode: created.data.invite.code,
      codeExpiresAt: created.data.invite.expiresAt,
      reviewLink: reviewLink(tenant.slug, tenant.review_token),
    };
  } catch (cause) {
    const error = cause instanceof AppError ? cause : new AppError("CRM_WORKFLOW_FAILED");
    return failure(
      error,
      {},
      // A missing audit row means the client exists but the action was not
      // recorded, so it must not claim the client was not created.
      error.code === "CRM_AUDIT_WRITE_FAILED"
        ? error.message
        : "The client was not created. Check the server log for the failure.",
    );
  }
}
