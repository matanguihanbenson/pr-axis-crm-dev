"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdminContext } from "@/lib/auth/admin-context";
import {
  PASSWORD_RESET_EMAIL_SUBJECT,
  passwordResetEmailBody,
  passwordResetTokenLink,
} from "@/lib/auth/password-reset";
import {
  deleteTenantCustomerData,
  findTenantCustomerByIdentity,
  getContactMergeInfo,
  importTenantContactRows,
  mergeTenantContacts,
  previewTenantContactImport,
  type ImportReport,
} from "@/lib/db/admin-contacts";
import type { ContactMergeInfo } from "@/lib/contact-import";
import { recordAuditOrThrow } from "@/lib/db/audit";
import {
  claimMailOutbox,
  completeMailOutbox,
  failMailOutbox,
} from "@/lib/db/mail-outbox";
import { markTenantReviewed } from "@/lib/db/client-review";
import { resetTenantIntegration, type IntegrationId } from "@/lib/db/integrations";
import { linkMembership } from "@/lib/db/membership";
import { duplicateTenantSetup } from "@/lib/db/tenant-duplicate";
import { getTenantCredential, saveTenantCredentialValue } from "@/lib/db/credentials";
import { resolveHealthEvent } from "@/lib/db/health";
import { setTenantModuleEnabled } from "@/lib/db/modules";
import {
  restoreTenantModuleFeatures,
  setTenantModuleFeatureEnabled,
} from "@/lib/db/module-features";
import {
  featureDefault,
  platformFeatureState,
  platformModuleState,
  readPlatformSettings,
  setPlatformFeatureDefault,
  setPlatformFeatureEnabled,
  setPlatformModuleDefault,
  setPlatformModuleEnabled,
} from "@/lib/db/platform-modules";
import {
  createResentMessage,
  createTestMessage,
  listFailedMessages,
  markMessageResult,
} from "@/lib/db/messages";
import { addTenantNote, deleteTenantNote } from "@/lib/db/notes";
import {
  approveTenant,
  repairTenantOwner,
  completeOnboardingForTenant,
  regenerateOnboardingCode,
  requestOnboardingChanges,
  resetTenantOnboarding,
  saveMessageCopy,
  sendOnboardingLink,
  type AdminOnboardingInput,
  type MessageCopyKey,
  type SendChannel,
} from "@/lib/db/onboarding";
import {
  markInvoicePaid,
  sendBillingPortalLink,
  sendInvoiceCopy,
  PAYMENT_METHODS,
} from "@/lib/db/invoices";
import { changeTenantPlan, previewTenantPlanChange } from "@/lib/db/tenant-plan";
import { PLAN_LABEL } from "@/lib/plans";
import { resetTenantData } from "@/lib/db/tenant-reset";
import { platformChannelAvailability, sendPlatformMessage } from "@/lib/providers/platform";
import { addTenantService, removeTenantService } from "@/lib/db/services";
import { listTenantInvites, revokeTenantInvite } from "@/lib/db/tenant-invites";
import { getTenantById } from "@/lib/db/tenants";
import { bookingSettingsFrom } from "@/lib/booking";
import {
  bookingSettingsInputFrom,
  meetingMethodsInputFrom,
  parseBookingIntro,
  parseBookingSettings,
  parseMeetingMethods,
} from "@/lib/booking-settings";
import { saveBookingCapacity } from "@/lib/db/booking-settings";
import type { TenantStatus } from "@/lib/db/types";
import { sendLoginInvite } from "@/lib/auth/login-invite";
import { AppError, describeError } from "@/lib/errors";
import { logHealthEvent } from "@/lib/errors/log";
import type { NoteState, SettingsState } from "@/lib/forms/states";
import { featureIsAlwaysOn, getModule, getModuleFeature } from "@/lib/modules";
import { sendBusinessSms } from "@/lib/providers";
import { sendEmail } from "@/lib/providers/resend";
import { getAdminSupabase } from "@/lib/supabase/admin";
import {
  businessHoursSchema,
  firstIssue,
  messageCopySchema,
  requestChangesSchema,
  tenantServiceSchema,
  tenantSettingsAdminSchema,
} from "@/lib/utils/validation";

const PLATFORM_OFF_NOTE = "Switched off for all clients in System → Modules.";
const RESEND_ALREADY_GONE = "This message has already gone.";
const MODULE_OFF_NOTE = "This module is off. Turn it on to change its features.";

function revalidateClient(tenantId: string, moduleId?: string) {
  revalidatePath("/admin/clients");
  revalidatePath(`/admin/clients/${tenantId}`);
  if (moduleId) revalidatePath(`/admin/clients/${tenantId}/modules/${moduleId}`);
  revalidatePath("/admin/system");
  revalidatePath("/admin");
}

function revalidatePlatform(moduleId: string) {
  revalidateClient("");
  revalidatePath(`/admin/system/modules/${moduleId}`);
}

// Only the three lifecycle moves this action can make. Onboarding and
// ready_for_review move through their own flows, not this one.
const STATUS_AUDIT: Partial<Record<TenantStatus, string>> = {
  active: "tenant.resumed",
  paused: "tenant.paused",
  offboarded: "tenant.offboarded",
};

export async function changeTenantStatus(
  tenantId: string,
  status: TenantStatus,
): Promise<{ error: string | null }> {
  try {
    const { session, supabase } = await requireAdminContext();
    const { data: current } = await supabase
      .from("tenants")
      .select("status")
      .eq("id", tenantId)
      .maybeSingle<{ status: TenantStatus }>();

    const { error } = await supabase
      .from("tenants")
      .update({ status, updated_at: new Date().toISOString() })
      .eq("id", tenantId);

    if (error) {
      return { error: `The status was not changed. ${error.message} (${error.code ?? "no code"})` };
    }

    const action =
      status === "active"
        ? current?.status === "offboarded"
          ? "tenant.restored"
          : "tenant.resumed"
        : (STATUS_AUDIT[status] ?? "tenant.status_changed");
    await recordAuditOrThrow({
      tenantId,
      actorId: session.userId,
      actorRole: session.profile.role,
      action,
      targetType: "tenant",
      targetId: tenantId,
      detail: { status },
    });

    revalidateClient(tenantId);
    return { error: null };
  } catch (cause) {
    return { error: cause instanceof AppError ? describeError(cause) : "The status was not changed." };
  }
}

export async function changeManyTenantStatuses(
  targets: Array<{ id: string; name: string }>,
  status: TenantStatus,
): Promise<{ updated: number; failures: Array<{ name: string; error: string }> }> {
  const { session, supabase } = await requireAdminContext();
  const failures: Array<{ name: string; error: string }> = [];
  let updated = 0;

  for (const target of targets) {
    const { data: current } = await supabase
      .from("tenants")
      .select("status")
      .eq("id", target.id)
      .maybeSingle<{ status: TenantStatus }>();

    const { error } = await supabase
      .from("tenants")
      .update({ status, updated_at: new Date().toISOString() })
      .eq("id", target.id);

    if (error) {
      failures.push({ name: target.name, error: `${error.message} (${error.code ?? "no code"})` });
      continue;
    }

    await recordAuditOrThrow({
      tenantId: target.id,
      actorId: session.userId,
      actorRole: session.profile.role,
      action:
        status === "active"
          ? current?.status === "offboarded"
            ? "tenant.restored"
            : "tenant.resumed"
          : (STATUS_AUDIT[status] ?? "tenant.status_changed"),
      targetType: "tenant",
      targetId: target.id,
      detail: { status, batch: true },
    });
    updated += 1;
    revalidateClient(target.id);
  }

  return { updated, failures };
}

export async function toggleTenantModule(
  tenantId: string,
  moduleId: string,
  requested: boolean,
): Promise<{ enabled: boolean; error: string | null }> {
  const definition = getModule(moduleId);

  if (!tenantId || !definition) {
    return { enabled: !requested, error: "That module is not in the registry." };
  }
  if (definition.alwaysOn && !requested) {
    return { enabled: true, error: "The core CRM cannot be switched off." };
  }

  try {
    const { session, supabase } = await requireAdminContext();
    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const settings = await readPlatformSettings(admin);
    if (settings.ok) {
      const platform = platformModuleState(settings.data, moduleId);
      if (!platform.platformEnabled && requested) {
        return { enabled: false, error: PLATFORM_OFF_NOTE };
      }
    }

    const result = await setTenantModuleEnabled(
      supabase,
      tenantId,
      moduleId,
      requested,
      session.userId,
    );

    if (!result.ok) {
      return {
        enabled: !requested,
        error: `The module was not changed. ${result.error.message}`,
      };
    }

    await recordAuditOrThrow({
      tenantId,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: requested ? "module.enabled" : "module.disabled",
      targetType: "module",
      targetId: null,
      detail: { moduleId },
    });

    revalidateClient(tenantId);
    revalidatePath("/admin/system");
    return { enabled: result.data.enabled, error: null };
  } catch (cause) {
    return {
      enabled: !requested,
      error: cause instanceof AppError ? describeError(cause) : "The module was not changed.",
    };
  }
}

export async function toggleTenantModuleFeature(
  tenantId: string,
  moduleId: string,
  featureId: string,
  requested: boolean,
): Promise<{ enabled: boolean; error: string | null }> {
  const module = getModule(moduleId);
  const feature = getModuleFeature(moduleId, featureId);

  if (!tenantId || !module || !feature) {
    return { enabled: !requested, error: "That feature is not in the registry." };
  }
  if (featureIsAlwaysOn(moduleId, featureId) && !requested) {
    return { enabled: true, error: "The dashboard cannot be switched off." };
  }

  try {
    const { session } = await requireAdminContext();
    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const settings = await readPlatformSettings(admin);
    if (!settings.ok) {
      return { enabled: !requested, error: "The platform module settings could not be read." };
    }
    const platformModule = platformModuleState(settings.data, moduleId);
    const platformFeature = platformFeatureState(settings.data, moduleId, featureId);
    if (!platformModule.platformEnabled || !platformFeature.platformEnabled) {
      return { enabled: !requested, error: PLATFORM_OFF_NOTE };
    }

    if (!module.alwaysOn) {
      const { data: moduleRow } = await admin
        .from("tenant_modules")
        .select("enabled")
        .eq("tenant_id", tenantId)
        .eq("module_id", moduleId)
        .maybeSingle<{ enabled: boolean }>();
      if (!moduleRow?.enabled) {
        return { enabled: !requested, error: MODULE_OFF_NOTE };
      }
    }

    const result = await setTenantModuleFeatureEnabled(
      admin,
      tenantId,
      moduleId,
      featureId,
      requested,
      session.userId,
    );
    if (!result.ok) {
      return {
        enabled: !requested,
        error: `The feature was not changed. ${result.error.message}`,
      };
    }

    await recordAuditOrThrow({
      tenantId,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: requested ? "module.feature.enabled" : "module.feature.disabled",
      targetType: "module_feature",
      targetId: null,
      detail: { moduleId, featureId },
    });

    revalidateClient(tenantId, moduleId);
    return { enabled: result.data.enabled, error: null };
  } catch (cause) {
    return {
      enabled: !requested,
      error: cause instanceof AppError ? describeError(cause) : "The feature was not changed.",
    };
  }
}

export async function restoreTenantModuleFeatureDefaults(
  tenantId: string,
  moduleId: string,
): Promise<{ error: string | null }> {
  const module = getModule(moduleId);
  if (!tenantId || !module) return { error: "That module is not in the registry." };

  try {
    const { session } = await requireAdminContext();
    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const settings = await readPlatformSettings(admin);
    if (settings.ok && !platformModuleState(settings.data, moduleId).platformEnabled) {
      return { error: PLATFORM_OFF_NOTE };
    }

    if (!module.alwaysOn) {
      const { data: moduleRow } = await admin
        .from("tenant_modules")
        .select("enabled")
        .eq("tenant_id", tenantId)
        .eq("module_id", moduleId)
        .maybeSingle<{ enabled: boolean }>();
      if (!moduleRow?.enabled) return { error: MODULE_OFF_NOTE };
    }

    const result = await restoreTenantModuleFeatures(admin, tenantId, moduleId);
    if (!result.ok) {
      return { error: `The defaults were not restored. ${result.error.message}` };
    }

    await recordAuditOrThrow({
      tenantId,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: "module.features.restored",
      targetType: "module",
      targetId: null,
      detail: { moduleId },
    });

    revalidateClient(tenantId, moduleId);
    return { error: null };
  } catch (cause) {
    return {
      error: cause instanceof AppError ? describeError(cause) : "The defaults were not restored.",
    };
  }
}

export async function togglePlatformModule(
  moduleId: string,
  requested: boolean,
): Promise<{ enabled: boolean; error: string | null }> {
  const module = getModule(moduleId);
  if (!module) return { enabled: !requested, error: "That module is not in the registry." };
  if (module.alwaysOn && !requested) {
    return { enabled: true, error: "The core CRM cannot be switched off." };
  }

  try {
    const { session } = await requireAdminContext();
    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const before = await readPlatformSettings(admin);
    if (!before.ok) return { enabled: !requested, error: "The platform settings could not be read." };
    const oldValue = platformModuleState(before.data, moduleId).platformEnabled;

    const result = await setPlatformModuleEnabled(admin, moduleId, requested, session.userId);
    if (!result.ok) {
      return { enabled: !requested, error: `The module was not changed. ${result.error.message}` };
    }

    await recordAuditOrThrow({
      tenantId: null,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: requested ? "platform.module.enabled" : "platform.module.disabled",
      targetType: "module",
      targetId: null,
      detail: { moduleId, oldValue, newValue: requested, scope: "platform" },
    });

    revalidatePlatform(moduleId);
    return { enabled: result.data.platform_enabled, error: null };
  } catch (cause) {
    return {
      enabled: !requested,
      error: cause instanceof AppError ? describeError(cause) : "The module was not changed.",
    };
  }
}

export async function togglePlatformFeature(
  moduleId: string,
  featureId: string,
  requested: boolean,
): Promise<{ enabled: boolean; error: string | null }> {
  const feature = getModuleFeature(moduleId, featureId);
  if (!feature) return { enabled: !requested, error: "That feature is not in the registry." };
  if (featureIsAlwaysOn(moduleId, featureId) && !requested) {
    return { enabled: true, error: "The dashboard cannot be switched off." };
  }

  try {
    const { session } = await requireAdminContext();
    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const before = await readPlatformSettings(admin);
    if (!before.ok) return { enabled: !requested, error: "The platform settings could not be read." };
    const oldValue = platformFeatureState(before.data, moduleId, featureId).platformEnabled;

    const result = await setPlatformFeatureEnabled(
      admin,
      moduleId,
      featureId,
      requested,
      session.userId,
    );
    if (!result.ok) {
      return { enabled: !requested, error: `The feature was not changed. ${result.error.message}` };
    }

    await recordAuditOrThrow({
      tenantId: null,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: requested ? "platform.feature.enabled" : "platform.feature.disabled",
      targetType: "module_feature",
      targetId: null,
      detail: { moduleId, featureId, oldValue, newValue: requested, scope: "platform" },
    });

    revalidatePlatform(moduleId);
    return { enabled: result.data.platform_enabled, error: null };
  } catch (cause) {
    return {
      enabled: !requested,
      error: cause instanceof AppError ? describeError(cause) : "The feature was not changed.",
    };
  }
}

export async function setPlatformModuleNewTenantDefault(
  moduleId: string,
  requested: boolean,
): Promise<{ enabled: boolean; error: string | null }> {
  const module = getModule(moduleId);
  if (!module) return { enabled: !requested, error: "That module is not in the registry." };

  try {
    const { session } = await requireAdminContext();
    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const before = await readPlatformSettings(admin);
    if (!before.ok) return { enabled: !requested, error: "The platform settings could not be read." };
    const oldValue = platformModuleState(before.data, moduleId).defaultEnabled;

    const result = await setPlatformModuleDefault(admin, moduleId, requested, session.userId);
    if (!result.ok) {
      return { enabled: !requested, error: `The default was not changed. ${result.error.message}` };
    }

    await recordAuditOrThrow({
      tenantId: null,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: "platform.module.default.changed",
      targetType: "module",
      targetId: null,
      detail: { moduleId, oldValue, newValue: requested, scope: "platform" },
    });

    revalidatePlatform(moduleId);
    return { enabled: result.data.default_enabled ?? requested, error: null };
  } catch (cause) {
    return {
      enabled: !requested,
      error: cause instanceof AppError ? describeError(cause) : "The default was not changed.",
    };
  }
}

export async function setPlatformFeatureNewTenantDefault(
  moduleId: string,
  featureId: string,
  requested: boolean,
): Promise<{ enabled: boolean; error: string | null }> {
  const feature = getModuleFeature(moduleId, featureId);
  if (!feature) return { enabled: !requested, error: "That feature is not in the registry." };

  try {
    const { session } = await requireAdminContext();
    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const before = await readPlatformSettings(admin);
    if (!before.ok) return { enabled: !requested, error: "The platform settings could not be read." };
    const oldValue = featureDefault(before.data, moduleId, featureId);

    const result = await setPlatformFeatureDefault(
      admin,
      moduleId,
      featureId,
      requested,
      session.userId,
    );
    if (!result.ok) {
      return { enabled: !requested, error: `The default was not changed. ${result.error.message}` };
    }

    await recordAuditOrThrow({
      tenantId: null,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: "platform.feature.default.changed",
      targetType: "module_feature",
      targetId: null,
      detail: { moduleId, featureId, oldValue, newValue: requested, scope: "platform" },
    });

    revalidatePlatform(moduleId);
    return { enabled: result.data.default_enabled ?? requested, error: null };
  } catch (cause) {
    return {
      enabled: !requested,
      error: cause instanceof AppError ? describeError(cause) : "The default was not changed.",
    };
  }
}

export async function saveTenantSettings(
  _previous: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  const parsed = tenantSettingsAdminSchema.safeParse({
    businessName: formData.get("businessName"),
    contactName: formData.get("contactName") ?? "",
    contactEmail: formData.get("contactEmail") ?? "",
    contactPhone: formData.get("contactPhone") ?? "",
    notifyEmail: formData.get("notifyEmail") ?? "",
    notifyPhone: formData.get("notifyPhone") ?? "",
    bookingLink: formData.get("bookingLink") ?? "",
    businessAddress: formData.get("businessAddress") ?? "",
    businessPhone: formData.get("businessPhone") ?? "",
    messageName: formData.get("messageName") ?? "",
    timezone: formData.get("timezone") ?? "",
    businessHours: formData.get("businessHours") ?? "",
    brandColor: formData.get("brandColor") ?? "",
    theme: formData.get("theme"),
    mode: formData.get("mode"),
  });

  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      fields[key] ??= issue.message;
    }
    return { error: firstIssue(parsed.error), notice: null, fields };
  }

  const tenantId = String(formData.get("tenantId") ?? "");
  if (!tenantId) {
    return { error: "The client was not identified. Reload the page and try again.", notice: null, fields: {} };
  }

  let businessHours: Record<string, unknown> | null = null;
  const hoursText = (parsed.data.businessHours ?? "").trim();
  if (hoursText !== "") {
    let decoded: unknown;
    try {
      decoded = JSON.parse(hoursText);
    } catch {
      return { error: "The business hours could not be read.", notice: null, fields: { businessHours: "The business hours could not be read." } };
    }
    const hours = businessHoursSchema.safeParse(decoded);
    if (!hours.success) {
      return {
        error: "The business hours could not be read.",
        notice: null,
        fields: { businessHours: "The business hours could not be read." },
      };
    }
    businessHours = hours.data;
  }

  try {
    const { session, supabase } = await requireAdminContext();
    // The reviews page link belongs to the client's own Settings, so this form
    // has no field for it and must hand the stored value back unchanged.
    const { data: stored } = await supabase
      .from("tenants")
      .select("review_link")
      .eq("id", tenantId)
      .maybeSingle<{ review_link: string | null }>();

    const { error } = await supabase.rpc("update_tenant_settings", {
      p_tenant_id: tenantId,
      p_business_name: parsed.data.businessName,
      p_contact_name: parsed.data.contactName ?? "",
      p_contact_email: parsed.data.contactEmail,
      p_contact_phone: parsed.data.contactPhone,
      p_notify_email: parsed.data.notifyEmail,
      p_notify_phone: parsed.data.notifyPhone,
      p_booking_link: parsed.data.bookingLink,
      p_review_link: stored?.review_link ?? "",
      p_brand_color: parsed.data.brandColor,
      p_theme: parsed.data.theme,
      p_mode: parsed.data.mode,
      p_business_address: parsed.data.businessAddress ?? "",
      p_business_phone: parsed.data.businessPhone ?? "",
      p_business_hours: businessHours,
      p_message_name: parsed.data.messageName ?? "",
      p_timezone: parsed.data.timezone ?? "",
    });

    if (error) {
      return {
        error: `The settings were not saved. ${error.message} (${error.code ?? "no code"})`,
        notice: null,
        fields: {},
      };
    }

    await recordAuditOrThrow({
      tenantId,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: "tenant.settings_updated",
      targetType: "tenant",
      targetId: tenantId,
      detail: { theme: parsed.data.theme, mode: parsed.data.mode },
    });

    revalidateClient(tenantId);
    return { error: null, notice: "Settings saved.", fields: {} };
  } catch (cause) {
    return {
      error: cause instanceof AppError ? describeError(cause) : "The settings were not saved.",
      notice: null,
      fields: {},
    };
  }
}

export async function saveBookingCapacitySettings(
  _previous: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  const tenantId = String(formData.get("tenantId") ?? "");

  try {
    const { session, supabase } = await requireAdminContext();
    const tenant = await getTenantById(supabase, tenantId);
    if (!tenant.ok) throw tenant.error;
    if (!tenant.data) throw new AppError("CRM_TENANT_NOT_FOUND");

    const parsed = parseBookingSettings(
      bookingSettingsInputFrom(formData),
      tenant.data.business_hours,
    );
    if (!parsed.ok) return { error: parsed.error, notice: null, fields: parsed.fields };

    const methods = parseMeetingMethods(
      meetingMethodsInputFrom(formData),
      tenant.data.business_address,
    );
    if (!methods.ok) return { error: methods.error, notice: null, fields: methods.fields };

    const intro = parseBookingIntro(String(formData.get("bookingIntro") ?? ""));
    if (!intro.ok) return { error: intro.error, notice: null, fields: intro.fields };

    const saved = await saveBookingCapacity(
      supabase,
      tenantId,
      bookingSettingsFrom(tenant.data),
      { ...parsed.values, meetingMethods: methods.values, intro: intro.value },
      { actorId: session.userId, actorRole: session.profile.role },
      "admin",
    );
    if (!saved.ok) {
      const thrown = String(saved.error.detail.thrown ?? saved.error.message);
      const databaseCode = String(saved.error.detail.databaseCode ?? "no code");
      return {
        error: `The settings were not saved. ${thrown} (${databaseCode})`,
        notice: null,
        fields: {},
      };
    }

    revalidateClient(tenantId, "booking_page");
    revalidatePath("/booking");
    return { error: null, notice: "Booking settings saved.", fields: {} };
  } catch (cause) {
    return {
      error: cause instanceof AppError ? describeError(cause) : "The settings were not saved.",
      notice: null,
      fields: {},
    };
  }
}

const credentialSchema = z.object({
  provider: z.enum(["plivo", "twilio", "resend", "stripe", "google"], {
    message: "Choose one of the supported providers.",
  }),
  label: z.string().trim().min(1, "Add a label so you can tell this credential apart.").max(120),
  value: z.string().min(1, "Enter the credential value."),
});

export async function saveTenantCredential(
  _previous: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  const parsed = credentialSchema.safeParse({
    provider: formData.get("provider"),
    label: formData.get("label"),
    value: formData.get("value"),
  });

  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      fields[String(issue.path[0] ?? "form")] ??= issue.message;
    }
    return { error: firstIssue(parsed.error), notice: null, fields };
  }

  const tenantId = String(formData.get("tenantId") ?? "");
  if (!tenantId) {
    return { error: "The client was not identified. Reload the page and try again.", notice: null, fields: {} };
  }

  try {
    const { session } = await requireAdminContext();
    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const saved = await saveTenantCredentialValue(admin, {
      tenantId,
      provider: parsed.data.provider,
      label: parsed.data.label,
      value: parsed.data.value,
    });

    if (!saved.ok) {
      return {
        error: `The credential was not saved. ${saved.error.message}`,
        notice: null,
        fields: {},
      };
    }

    await recordAuditOrThrow({
      tenantId,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: "tenant.credential_set",
      targetType: "credential",
      targetId: null,
      detail: { provider: parsed.data.provider, label: parsed.data.label },
    });

    revalidateClient(tenantId);
    return { error: null, notice: "Credential saved. Its value is never shown again.", fields: {} };
  } catch (cause) {
    return {
      error: cause instanceof AppError ? describeError(cause) : "The credential was not saved.",
      notice: null,
      fields: {},
    };
  }
}

export async function approveClient(tenantId: string): Promise<{ error: string | null }> {
  try {
    const { session } = await requireAdminContext();
    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const result = await approveTenant(admin, tenantId, {
      actorId: session.userId,
      actorRole: session.profile.role,
    });
    if (!result.ok) return { error: `${result.error.code}: ${result.error.message}` };

    revalidateClient(tenantId);
    return { error: null };
  } catch (cause) {
    return {
      error:
        cause instanceof AppError ? describeError(cause) : "The client was not approved.",
    };
  }
}

export async function markClientReviewed(tenantId: string): Promise<{ error: string | null }> {
  const parsed = z.string().uuid().safeParse(tenantId);
  if (!parsed.success) return { error: "That client id is not valid." };

  try {
    const { session } = await requireAdminContext();
    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const result = await markTenantReviewed(admin, parsed.data, {
      actorId: session.userId,
      actorRole: session.profile.role,
    });
    if (!result.ok) return { error: describeError(result.error) };

    revalidateClient(parsed.data);
    return { error: null };
  } catch (cause) {
    return {
      error:
        cause instanceof AppError
          ? describeError(cause)
          : "The client was not marked reviewed.",
    };
  }
}

export async function repairClientOwner(
  tenantId: string,
): Promise<{ error: string | null; notice: string | null }> {
  try {
    const { session } = await requireAdminContext();
    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const result = await repairTenantOwner(admin, tenantId, {
      actorId: session.userId,
      actorRole: session.profile.role,
    });
    if (!result.ok) return { error: describeError(result.error), notice: null };

    revalidateClient(tenantId);
    return { error: null, notice: "Owner account linked. They can sign in now." };
  } catch (cause) {
    return {
      error:
        cause instanceof AppError ? describeError(cause) : "The owner account was not repaired.",
      notice: null,
    };
  }
}

export async function requestClientChanges(
  tenantId: string,
  note: string,
): Promise<{ error: string | null }> {
  const parsed = requestChangesSchema.safeParse({ note });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  try {
    const { session } = await requireAdminContext();
    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const result = await requestOnboardingChanges(admin, tenantId, parsed.data.note, {
      actorId: session.userId,
      actorRole: session.profile.role,
    });
    if (!result.ok) return { error: describeError(result.error) };

    revalidateClient(tenantId);
    return { error: null };
  } catch (cause) {
    return {
      error:
        cause instanceof AppError ? describeError(cause) : "The changes were not requested.",
    };
  }
}

export async function sendClientOnboardingLink(
  tenantId: string,
  channel: SendChannel,
): Promise<{ error: string | null; notice: string | null }> {
  try {
    const { session } = await requireAdminContext();
    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const tenant = await getTenantById(admin, tenantId);
    if (!tenant.ok) return { error: `${tenant.error.code}: ${tenant.error.message}`, notice: null };
    if (!tenant.data) return { error: "That client no longer exists.", notice: null };

    const sent = await sendOnboardingLink(admin, tenant.data, channel, {
      actorId: session.userId,
      actorRole: session.profile.role,
    });
    if (!sent.ok) return { error: describeError(sent.error), notice: null };

    revalidateClient(tenantId);
    return { error: null, notice: "Onboarding link sent." };
  } catch (cause) {
    return {
      error: cause instanceof AppError ? describeError(cause) : "The link was not sent.",
      notice: null,
    };
  }
}

export async function regenerateClientCode(
  tenantId: string,
  channel: SendChannel,
): Promise<{ error: string | null; notice: string | null }> {
  try {
    const { session } = await requireAdminContext();
    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const result = await regenerateOnboardingCode(admin, tenantId, channel, {
      actorId: session.userId,
      actorRole: session.profile.role,
    });
    if (!result.ok) return { error: describeError(result.error), notice: null };

    revalidateClient(tenantId);
    return { error: null, notice: "New code created and sent. The old code no longer works." };
  } catch (cause) {
    return {
      error:
        cause instanceof AppError ? describeError(cause) : "The code was not regenerated.",
      notice: null,
    };
  }
}

export async function addServiceAction(
  tenantId: string,
  name: string,
): Promise<{ error: string | null }> {
  const parsed = tenantServiceSchema.safeParse({ name });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  try {
    const { session, supabase } = await requireAdminContext();
    const result = await addTenantService(supabase, tenantId, parsed.data.name);
    if (!result.ok) return { error: `${result.error.code}: ${result.error.message}` };

    await recordAuditOrThrow({
      tenantId,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: "tenant.service_added",
      targetType: "tenant",
      targetId: tenantId,
      detail: { name: parsed.data.name },
    });

    revalidateClient(tenantId);
    return { error: null };
  } catch (cause) {
    return {
      error: cause instanceof AppError ? `${cause.code}: ${cause.message}` : "The service was not added.",
    };
  }
}

export async function removeServiceAction(
  tenantId: string,
  name: string,
): Promise<{ error: string | null }> {
  try {
    const { session, supabase } = await requireAdminContext();
    const result = await removeTenantService(supabase, tenantId, name);
    if (!result.ok) return { error: `${result.error.code}: ${result.error.message}` };

    await recordAuditOrThrow({
      tenantId,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: "tenant.service_removed",
      targetType: "tenant",
      targetId: tenantId,
      detail: { name },
    });

    revalidateClient(tenantId);
    return { error: null };
  } catch (cause) {
    return {
      error:
        cause instanceof AppError ? `${cause.code}: ${cause.message}` : "The service was not removed.",
    };
  }
}

export async function saveMessageCopyAction(
  tenantId: string,
  key: MessageCopyKey,
  copy: string,
): Promise<{ error: string | null }> {
  const parsed = messageCopySchema.safeParse({ copy });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  try {
    const { session, supabase } = await requireAdminContext();
    const result = await saveMessageCopy(supabase, tenantId, key, parsed.data.copy);
    if (!result.ok) return { error: `${result.error.code}: ${result.error.message}` };

    await recordAuditOrThrow({
      tenantId,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: "tenant.message_copy_updated",
      targetType: "tenant",
      targetId: tenantId,
      detail: { key },
    });

    revalidateClient(tenantId);
    return { error: null };
  } catch (cause) {
    return {
      error: cause instanceof AppError ? `${cause.code}: ${cause.message}` : "The copy was not saved.",
    };
  }
}

export async function addNoteAction(
  _previous: NoteState,
  formData: FormData,
): Promise<NoteState> {
  const tenantId = String(formData.get("tenantId") ?? "");
  const body = String(formData.get("body") ?? "").trim();

  if (!tenantId) return { error: "The client was not identified. Reload the page.", notice: null };
  if (!body) return { error: "Write a note before adding it.", notice: null };
  if (body.length > 4000) return { error: "A note may be at most 4000 characters.", notice: null };

  try {
    const { session, supabase } = await requireAdminContext();
    const result = await addTenantNote(supabase, tenantId, session.userId, body);
    if (!result.ok) {
      return { error: `The note was not saved. ${result.error.message}`, notice: null };
    }

    await recordAuditOrThrow({
      tenantId,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: "tenant.note_added",
      targetType: "note",
      targetId: result.data.id,
      detail: {},
    });

    revalidateClient(tenantId);
    return { error: null, notice: "Note added." };
  } catch (cause) {
    return {
      error: cause instanceof AppError ? describeError(cause) : "The note was not saved.",
      notice: null,
    };
  }
}

/**
 * The Undo on the note-deleted toast. A note body is the whole record, so
 * re-adding it with the same text restores what the delete removed.
 */
export async function restoreTenantNote(
  tenantId: string,
  body: string,
): Promise<{ error: string | null }> {
  const parsed = z.string().trim().min(1).max(4000).safeParse(body);
  if (!parsed.success) return { error: "A note may be at most 4000 characters." };

  try {
    const { session, supabase } = await requireAdminContext();
    const result = await addTenantNote(supabase, tenantId, session.userId, parsed.data);
    if (!result.ok) return { error: `The note was not restored. ${result.error.message}` };

    await recordAuditOrThrow({
      tenantId,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: "tenant.note_added",
      targetType: "note",
      targetId: result.data.id,
      detail: { restored: true },
    });

    revalidateClient(tenantId);
    return { error: null };
  } catch (cause) {
    return { error: cause instanceof AppError ? describeError(cause) : "The note was not restored." };
  }
}

export async function removeTenantNote(tenantId: string, noteId: string): Promise<{ error: string | null }> {
  try {
    const { session, supabase } = await requireAdminContext();
    const { data: note } = await supabase
      .from("tenant_notes")
      .select("id, tenant_id")
      .eq("tenant_id", tenantId)
      .eq("id", noteId)
      .maybeSingle<{ id: string; tenant_id: string }>();

    if (!note) return { error: "That note no longer exists." };

    const result = await deleteTenantNote(supabase, tenantId, noteId);
    if (!result.ok) return { error: `The note was not deleted. ${result.error.message}` };

    await recordAuditOrThrow({
      tenantId: note.tenant_id,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: "tenant.note_deleted",
      targetType: "note",
      targetId: noteId,
      detail: {},
    });

    revalidateClient(note.tenant_id);
    return { error: null };
  } catch (cause) {
    return { error: cause instanceof AppError ? describeError(cause) : "The note was not deleted." };
  }
}

export async function resolveTenantError(eventId: string): Promise<{ error: string | null }> {
  try {
    const { session, supabase } = await requireAdminContext();
    const result = await resolveHealthEvent(supabase, eventId, session.userId);
    if (!result.ok) return { error: `The error was not resolved. ${result.error.message}` };

    await recordAuditOrThrow({
      tenantId: result.data.tenant_id,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: "health.resolved",
      targetType: "health_event",
      targetId: eventId,
      detail: { code: result.data.code },
    });

    if (result.data.tenant_id) revalidateClient(result.data.tenant_id);
    return { error: null };
  } catch (cause) {
    return { error: cause instanceof AppError ? describeError(cause) : "The error was not resolved." };
  }
}

/**
 * The reset link goes to the user's inbox, never to the admin, and the password
 * is never seen or set here. The admin API mints the recovery link without a
 * PKCE verifier, so it works when the client opens it in a different browser.
 */
export async function resetClientPassword(
  tenantId: string,
  userId: string,
): Promise<{ error: string | null }> {
  try {
    const { session } = await requireAdminContext();
    const target = await readTenantMember(tenantId, userId);
    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const { data, error } = await admin.auth.admin.generateLink({
      type: "recovery",
      email: target.email,
    });
    if (error) return { error: `The reset link could not be created. ${error.message}` };

    await sendPlatformMessage({
      channel: "email",
      to: target.email,
      subject: PASSWORD_RESET_EMAIL_SUBJECT,
      body: passwordResetEmailBody(passwordResetTokenLink(data.properties.hashed_token)),
    });

    await recordAuditOrThrow({
      tenantId,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: "admin.password_reset_link_sent",
      targetType: "user",
      targetId: userId,
      detail: { email: target.email },
    });

    return { error: null };
  } catch (cause) {
    return {
      error: cause instanceof AppError ? describeError(cause) : "The reset link could not be sent.",
    };
  }
}

const CLIENT_PREVIEW_EXPIRY_DAYS = 30;

/**
 * The client preview is a bearer link with sample data only. Turning it off
 * keeps the token, so turning it back on revives the same link with a fresh
 * expiry; regenerating is the action that replaces the token.
 */
export async function setClientPreviewEnabled(
  tenantId: string,
  enabled: boolean,
): Promise<{ error: string | null }> {
  try {
    const { session } = await requireAdminContext();
    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const expiresAt = enabled
      ? new Date(Date.now() + CLIENT_PREVIEW_EXPIRY_DAYS * 86_400_000).toISOString()
      : null;
    const { data, error } = await admin
      .from("tenants")
      .update({
        preview_enabled: enabled,
        preview_expires_at: expiresAt,
        updated_at: new Date().toISOString(),
      })
      .eq("id", tenantId)
      .select("id")
      .maybeSingle<{ id: string }>();
    if (error) return { error: `The preview was not updated. ${error.message}` };
    if (!data) throw new AppError("CRM_TENANT_NOT_FOUND");

    await recordAuditOrThrow({
      tenantId,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: enabled ? "preview.enabled" : "preview.disabled",
      targetType: "tenant",
      targetId: tenantId,
      detail: { expiresAt },
    });

    revalidateClient(tenantId);
    return { error: null };
  } catch (cause) {
    return {
      error:
        cause instanceof AppError ? describeError(cause) : "The client preview was not updated.",
    };
  }
}

export async function regenerateClientPreviewToken(
  tenantId: string,
): Promise<{ error: string | null }> {
  try {
    const { session } = await requireAdminContext();
    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const token = randomBytes(24).toString("hex");
    const { data, error } = await admin
      .from("tenants")
      .update({ preview_token: token, updated_at: new Date().toISOString() })
      .eq("id", tenantId)
      .select("id")
      .maybeSingle<{ id: string }>();
    if (error) return { error: `The preview link was not regenerated. ${error.message}` };
    if (!data) throw new AppError("CRM_TENANT_NOT_FOUND");

    await recordAuditOrThrow({
      tenantId,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: "preview.token_regenerated",
      targetType: "tenant",
      targetId: tenantId,
      detail: {},
    });

    revalidateClient(tenantId);
    return { error: null };
  } catch (cause) {
    return {
      error:
        cause instanceof AppError
          ? describeError(cause)
          : "The client preview link was not regenerated.",
    };
  }
}

/**
 * Every refresh token for the user is revoked, so each device signs out when it
 * next refreshes, within the hour. This is not a ban: the user can sign in
 * again straight away.
 */
export async function forceSignOutEverywhere(
  tenantId: string,
  userId: string,
): Promise<{ error: string | null }> {
  try {
    const { session } = await requireAdminContext();
    const target = await readTenantMember(tenantId, userId);
    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const { error } = await admin.rpc("revoke_all_user_sessions", { p_user_id: userId });
    if (error) return { error: `The sessions could not be revoked. ${error.message}` };

    await recordAuditOrThrow({
      tenantId,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: "admin.forced_sign_out_everywhere",
      targetType: "user",
      targetId: userId,
      detail: { email: target.email },
    });

    return { error: null };
  } catch (cause) {
    return {
      error: cause instanceof AppError ? describeError(cause) : "The sessions could not be revoked.",
    };
  }
}

export async function resendClientInvite(
  tenantId: string,
  userId: string,
): Promise<{ error: string | null }> {
  try {
    const { session } = await requireAdminContext();
    const target = await readTenantMember(tenantId, userId);
    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    await sendLoginInvite(admin, target.email);

    await recordAuditOrThrow({
      tenantId,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: "admin.login_invite_resent",
      targetType: "user",
      targetId: userId,
      detail: { email: target.email },
    });

    return { error: null };
  } catch (cause) {
    return { error: cause instanceof AppError ? describeError(cause) : "The invite could not be resent." };
  }
}

/**
 * Removes every enrolled factor, so a client who lost their authenticator can
 * sign in with the password alone and enroll again afterwards.
 */
export async function disableClientTwoFactor(
  tenantId: string,
  userId: string,
): Promise<{ error: string | null }> {
  try {
    const { session } = await requireAdminContext();
    const target = await readTenantMember(tenantId, userId);
    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const listed = await admin.auth.admin.mfa.listFactors({ userId });
    if (listed.error) {
      return { error: `The two-factor factors could not be read. ${listed.error.message}` };
    }

    const factors = listed.data?.factors ?? [];
    if (factors.length === 0) return { error: new AppError("CRM_2FA_NOT_ENABLED").message };

    for (const factor of factors) {
      const removed = await admin.auth.admin.mfa.deleteFactor({ userId, id: factor.id });
      if (removed.error) {
        return { error: `A two-factor factor could not be removed. ${removed.error.message}` };
      }
    }

    await recordAuditOrThrow({
      tenantId,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: "admin.two_factor_disabled",
      targetType: "user",
      targetId: userId,
      detail: { email: target.email, factors: factors.length },
    });

    return { error: null };
  } catch (cause) {
    return {
      error: cause instanceof AppError ? describeError(cause) : "Two-factor authentication was not turned off.",
    };
  }
}

export async function changeClientEmail(
  tenantId: string,
  userId: string,
  newEmail: string,
): Promise<{ error: string | null }> {
  try {
    const { session } = await requireAdminContext();
    const email = newEmail.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      return { error: "Enter a valid email address." };
    }

    const target = await readTenantMember(tenantId, userId);
    if (target.email === email) return { error: "That is already this user's email address." };

    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const { error } = await admin.auth.admin.updateUserById(userId, { email });
    if (error) return { error: `The email could not be changed. ${error.message}` };

    await admin.from("profiles").update({ email }).eq("id", userId);
    if (target.role === "client_admin") {
      await admin.from("tenants").update({ contact_email: email }).eq("id", tenantId);
    }

    await recordAuditOrThrow({
      tenantId,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: "admin.client_email_changed",
      targetType: "user",
      targetId: userId,
      detail: { from: target.email, to: email },
    });

    return { error: null };
  } catch (cause) {
    return { error: cause instanceof AppError ? describeError(cause) : "The email could not be changed." };
  }
}

export async function listClientSessions(
  tenantId: string,
  userId: string,
): Promise<{
  error: string | null;
  sessions: Array<{
    id: string;
    user_agent: string | null;
    ip: string | null;
    created_at: string;
    updated_at: string;
  }>;
}> {
  try {
    await requireAdminContext();
    await readTenantMember(tenantId, userId);
    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const { data, error } = await admin.rpc("list_user_sessions", { p_user_id: userId });
    if (error) {
      return { error: `The sessions could not be read. ${error.message}`, sessions: [] };
    }

    return { error: null, sessions: data ?? [] };
  } catch (cause) {
    return {
      error: cause instanceof AppError ? describeError(cause) : "The sessions could not be read.",
      sessions: [],
    };
  }
}

export async function revokeClientSession(
  tenantId: string,
  userId: string,
  sessionId: string,
): Promise<{ error: string | null }> {
  try {
    const { session } = await requireAdminContext();
    const target = await readTenantMember(tenantId, userId);
    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const { data, error } = await admin.rpc("revoke_user_session", {
      p_user_id: userId,
      p_session_id: sessionId,
    });
    if (error) return { error: `The session could not be revoked. ${error.message}` };
    if (typeof data === "number" && data === 0) {
      return { error: new AppError("CRM_SESSION_NOT_FOUND").message };
    }

    await recordAuditOrThrow({
      tenantId,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: "admin.client_session_revoked",
      targetType: "user",
      targetId: userId,
      detail: { email: target.email, sessionId },
    });

    return { error: null };
  } catch (cause) {
    return { error: cause instanceof AppError ? describeError(cause) : "The session could not be revoked." };
  }
}

/**
 * Open the client app as the tenant's owner. The admin session cannot read the
 * tenant's data, so the only real way in is a Supabase sign-in link for that
 * tenant's owner, created with the service role and written to the audit log
 * first. The link is returned rather than followed here, so the caller can show
 * the toast and open the tab.
 */
export async function openTenantAccount(
  tenantId: string,
  reason: string,
): Promise<{ error: string | null; url: string | null }> {
  try {
    const { session } = await requireAdminContext();
    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    // §4.1.7: the reason is part of the audit record, so no reason means no link.
    const parsedReason = z.string().trim().min(1).safeParse(reason);
    if (!parsedReason.success) {
      return { error: "Enter a reason before opening the client's app.", url: null };
    }

    const owner = await currentTenantOwner(tenantId);
    if (!owner?.email) {
      return {
        error: "This client has no owner account yet. Create one before opening their app.",
        url: null,
      };
    }
    const ownerEmail = owner.email;

    await recordAuditOrThrow({
      tenantId,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: "admin.accessed_tenant",
      targetType: "tenant",
      targetId: tenantId,
      detail: { email: ownerEmail, reason: parsedReason.data },
    });

    const link = await admin.auth.admin.generateLink({ type: "magiclink", email: ownerEmail });
    if (link.error) {
      return {
        error: `The sign-in link could not be created. ${link.error.message}`,
        url: null,
      };
    }

    return { error: null, url: link.data.properties.action_link };
  } catch (cause) {
    return {
      error:
        cause instanceof AppError ? describeError(cause) : "The tenant account could not be opened.",
      url: null,
    };
  }
}

/**
 * §4.3.5: opens the tenant's booking page in test mode and records it, so the
 * audit log shows which admin tested which client's booking page.
 */
export async function openTenantBookingPage(
  tenantId: string,
): Promise<{ error: string | null; url: string | null }> {
  try {
    const { session, supabase } = await requireAdminContext();

    const { data: tenant, error } = await supabase
      .from("tenants")
      .select("slug, business_name")
      .eq("id", tenantId)
      .maybeSingle<{ slug: string; business_name: string }>();

    if (error) {
      return { error: `The client could not be read. ${error.message}`, url: null };
    }
    if (!tenant) throw new AppError("CRM_TENANT_NOT_FOUND");

    await recordAuditOrThrow({
      tenantId,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: "admin.booking_page_tested",
      targetType: "tenant",
      targetId: tenantId,
      detail: { businessName: tenant.business_name },
    });

    return { error: null, url: `/booking/${tenant.slug}?test=1` };
  } catch (cause) {
    return {
      error:
        cause instanceof AppError ? describeError(cause) : "The booking page could not be opened.",
      url: null,
    };
  }
}

// ---------------------------------------------------------------------------
// Users (spec §4.2)
// ---------------------------------------------------------------------------

const ROLE_INPUT = z.enum(["client_admin", "client_user"]);

type TenantMember = {
  email: string;
  role: "client_admin" | "client_user";
};

/**
 * The target user, read through the service role: the admin's session cannot
 * see another tenant's memberships reliably, and every user action must prove
 * the login belongs to this tenant before it changes anything.
 */
async function readTenantMember(tenantId: string, userId: string): Promise<TenantMember> {
  const admin = getAdminSupabase();
  if (!admin) throw new AppError("CRM_CONFIG_MISSING");

  const membership = await admin
    .from("tenant_members")
    .select("role")
    .eq("tenant_id", tenantId)
    .eq("user_id", userId)
    .maybeSingle<{ role: "client_admin" | "client_user" }>();

  if (membership.error) {
    throw new AppError("CRM_USER_NOT_FOUND", { detail: { thrown: membership.error.message } });
  }
  if (!membership.data) throw new AppError("CRM_USER_NOT_FOUND", { detail: { tenantId, userId } });

  const { data, error } = await admin
    .from("profiles")
    .select("email")
    .eq("id", userId)
    .maybeSingle<{ email: string }>();

  if (error) throw new AppError("CRM_USER_NOT_FOUND", { detail: { thrown: error.message } });
  if (!data) throw new AppError("CRM_USER_NOT_FOUND", { detail: { tenantId, userId } });
  return { email: data.email, role: membership.data.role };
}

async function currentTenantOwner(
  tenantId: string,
): Promise<{ id: string; email: string } | null> {
  const admin = getAdminSupabase();
  if (!admin) throw new AppError("CRM_CONFIG_MISSING");

  const membership = await admin
    .from("tenant_members")
    .select("user_id")
    .eq("tenant_id", tenantId)
    .eq("role", "client_admin")
    .limit(1)
    .maybeSingle<{ user_id: string }>();
  if (membership.error) {
    throw new AppError("CRM_USER_NOT_FOUND", { detail: { thrown: membership.error.message } });
  }
  if (!membership.data) return null;

  const { data: profile, error } = await admin
    .from("profiles")
    .select("email")
    .eq("id", membership.data.user_id)
    .maybeSingle<{ email: string }>();
  if (error) throw new AppError("CRM_USER_NOT_FOUND", { detail: { thrown: error.message } });

  return { id: membership.data.user_id, email: profile?.email ?? "" };
}

/**
 * Exactly one client_admin per tenant (platform spec §5). A promotion writes
 * the new owner first and the demotion second, so the tenant never sits
 * without one.
 */
export async function setTenantUserRole(
  tenantId: string,
  userId: string,
  role: string,
): Promise<{ error: string | null }> {
  try {
    const { session, supabase } = await requireAdminContext();
    const parsed = ROLE_INPUT.safeParse(role);
    if (!parsed.success) return { error: "Choose either client_admin or client_user." };

    const target = await readTenantMember(tenantId, userId);
    if (target.role === parsed.data) {
      return { error: new AppError("CRM_USER_ALREADY_HAS_ROLE").message };
    }
    if (parsed.data === "client_user" && target.role === "client_admin") {
      return { error: new AppError("CRM_CANNOT_DEMOTE_LAST_ADMIN").message };
    }

    const owner = parsed.data === "client_admin" ? await currentTenantOwner(tenantId) : null;

    const promoted = await supabase
      .from("tenant_members")
      .update({ role: "client_admin" })
      .eq("tenant_id", tenantId)
      .eq("user_id", userId);
    if (promoted.error) {
      return { error: `The role was not changed. ${promoted.error.message}` };
    }

    if (owner && owner.id !== userId) {
      const demoted = await supabase
        .from("tenant_members")
        .update({ role: "client_user" })
        .eq("tenant_id", tenantId)
        .eq("user_id", owner.id);
      if (demoted.error) {
        return {
          error: `The new owner was set, but the old owner was not demoted. ${demoted.error.message}`,
        };
      }
    }

    await recordAuditOrThrow({
      tenantId,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: "admin.role_changed",
      targetType: "user",
      targetId: userId,
      detail: {
        email: target.email,
        from: target.role,
        to: parsed.data,
        demoted: owner && owner.id !== userId ? owner.email : null,
      },
    });

    revalidateClient(tenantId);
    return { error: null };
  } catch (cause) {
    return { error: cause instanceof AppError ? describeError(cause) : "The role was not changed." };
  }
}

/** How many businesses this login can still enter. Zero means an account ban. */
async function usableMemberships(
  admin: NonNullable<ReturnType<typeof getAdminSupabase>>,
  userId: string,
): Promise<{ count: number; error: string | null }> {
  // Service role: a Praxis admin staff action must count the login's remaining
  // businesses across the platform before it can ban the account, so no tenant
  // filter can answer it.
  const { count, error } = await admin
    .from("tenant_members")
    .select("tenant_id", { count: "exact", head: true })
    .eq("user_id", userId)
    .is("suspended_at", null);
  if (error) return { count: 0, error: error.message };
  return { count: count ?? 0, error: null };
}

/**
 * The write is the schema check: a database without the suspension migration
 * gets one coded fix instead of a raw Postgres message, with no extra read.
 */
function isMissingSuspensionColumn(error: { code?: string; message: string }): boolean {
  return (
    (error.code === "42703" || error.code === "PGRST204") && error.message.includes("suspended_at")
  );
}

/**
 * Suspends this membership only. The auth ban is kept for the case it was meant
 * for: a login with no usable membership left, where an account-wide lock is
 * the same thing as losing every business.
 */
export async function suspendTenantUser(
  tenantId: string,
  userId: string,
): Promise<{ error: string | null }> {
  try {
    const { session } = await requireAdminContext();
    const target = await readTenantMember(tenantId, userId);
    if (target.role === "client_admin") {
      return { error: new AppError("CRM_CANNOT_SUSPEND_OWNER").message };
    }

    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const marked = await admin
      .from("tenant_members")
      .update({ suspended_at: new Date().toISOString() })
      .eq("tenant_id", tenantId)
      .eq("user_id", userId);
    if (marked.error) {
      if (isMissingSuspensionColumn(marked.error)) {
        throw new AppError("CRM_MEMBERSHIP_MIGRATION_REQUIRED");
      }
      return { error: `The user was not suspended. ${marked.error.message}` };
    }

    const remaining = await usableMemberships(admin, userId);
    if (remaining.error) {
      return {
        error: `The user is suspended in this business, but their other businesses could not be read. ${remaining.error}`,
      };
    }

    // A login with another usable business stays able to sign in; only losing
    // the last one makes the account-wide ban the honest state.
    if (remaining.count === 0) {
      // 876000h is 100 years: a ban cleared by unsuspend, not by waiting.
      const banned = await admin.auth.admin.updateUserById(userId, { ban_duration: "876000h" });
      if (banned.error) {
        return { error: `The membership was suspended, but the login was not locked. ${banned.error.message}` };
      }
    }

    await recordAuditOrThrow({
      tenantId,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: "admin.user_suspended",
      targetType: "user",
      targetId: userId,
      detail: { email: target.email, businessesLeft: remaining.count, loginBanned: remaining.count === 0 },
    });

    revalidateClient(tenantId);
    return { error: null };
  } catch (cause) {
    return { error: cause instanceof AppError ? describeError(cause) : "The user was not suspended." };
  }
}

export async function unsuspendTenantUser(
  tenantId: string,
  userId: string,
): Promise<{ error: string | null }> {
  try {
    const { session } = await requireAdminContext();
    const target = await readTenantMember(tenantId, userId);

    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const cleared = await admin
      .from("tenant_members")
      .update({ suspended_at: null })
      .eq("tenant_id", tenantId)
      .eq("user_id", userId);
    if (cleared.error) {
      if (isMissingSuspensionColumn(cleared.error)) {
        throw new AppError("CRM_MEMBERSHIP_MIGRATION_REQUIRED");
      }
      return { error: `The user was not unsuspended. ${cleared.error.message}` };
    }

    // This membership is usable again, so any account-wide ban is no longer the
    // right state, even when it was set by an earlier suspension elsewhere.
    const lifted = await admin.auth.admin.updateUserById(userId, { ban_duration: "none" });
    if (lifted.error) {
      return { error: `The business access was restored, but the login is still banned. ${lifted.error.message}` };
    }

    await recordAuditOrThrow({
      tenantId,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: "admin.user_unsuspended",
      targetType: "user",
      targetId: userId,
      detail: { email: target.email },
    });

    revalidateClient(tenantId);
    return { error: null };
  } catch (cause) {
    return { error: cause instanceof AppError ? describeError(cause) : "The user was not unsuspended." };
  }
}

/** The owner cannot be removed; ownership moves first (§4.2.5). */
export async function removeTenantUser(
  tenantId: string,
  userId: string,
): Promise<{ error: string | null }> {
  try {
    const { session } = await requireAdminContext();
    const target = await readTenantMember(tenantId, userId);
    if (target.role === "client_admin") {
      return { error: new AppError("CRM_CANNOT_REMOVE_OWNER").message };
    }

    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const removed = await admin
      .from("tenant_members")
      .delete()
      .eq("tenant_id", tenantId)
      .eq("user_id", userId);
    if (removed.error) return { error: `The user was not removed. ${removed.error.message}` };

    // Service role: the login is shared by every business it belongs to, so the
    // admin action must read all of them to know whether this was its last
    // membership.
    const remaining = await admin
      .from("tenant_members")
      .select("tenant_id")
      .eq("user_id", userId)
      .returns<Array<{ tenant_id: string }>>();
    if (remaining.error) {
      return {
        error: `The membership was removed, but their other businesses could not be read. ${remaining.error.message}`,
      };
    }

    // The login is shared by every business it belongs to, so the account is
    // deleted only when this was its last membership. A remaining business is
    // already the effective tenant: the database ignores an active id that has
    // no membership.
    if ((remaining.data?.length ?? 0) === 0) {
      const { error } = await admin.auth.admin.deleteUser(userId);
      if (error) {
        return {
          error: `The last membership was removed, but the account was not deleted. ${error.message}`,
        };
      }
    }

    await recordAuditOrThrow({
      tenantId,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: "admin.user_removed",
      targetType: "user",
      targetId: userId,
      detail: { email: target.email },
    });

    revalidateClient(tenantId);
    return { error: null };
  } catch (cause) {
    return { error: cause instanceof AppError ? describeError(cause) : "The user was not removed." };
  }
}

export type TenantInviteRow = {
  id: string;
  email: string;
  role: "client_admin" | "client_user";
  created_at: string;
  expires_at: string;
};

export async function listTenantInvitesForAdmin(
  tenantId: string,
): Promise<{ error: string | null; invites: TenantInviteRow[] }> {
  try {
    const { supabase } = await requireAdminContext();
    const invites = await listTenantInvites(supabase, tenantId);
    if (!invites.ok) return { error: invites.error.message, invites: [] };
    return { error: null, invites: invites.data };
  } catch (cause) {
    return {
      error: cause instanceof AppError ? describeError(cause) : "The pending invites were not read.",
      invites: [],
    };
  }
}

export async function revokeTenantInviteAction(
  tenantId: string,
  inviteId: string,
): Promise<{ error: string | null }> {
  try {
    const { session, supabase } = await requireAdminContext();
    const revoke = await revokeTenantInvite(supabase, tenantId, inviteId);
    if (!revoke.ok) return { error: revoke.error.message };
    if (!revoke.data) return { error: "That invite is no longer pending." };

    await recordAuditOrThrow({
      tenantId,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: "admin.invite_revoked",
      targetType: "tenant_invite",
      targetId: inviteId,
      detail: { email: revoke.data },
    });

    revalidateClient(tenantId);
    return { error: null };
  } catch (cause) {
    return { error: cause instanceof AppError ? describeError(cause) : "The invite was not revoked." };
  }
}

/**
 * New owner from the existing team, or by email. A new email is invited
 * through Supabase Auth, which also creates the profile row the trigger makes
 * for a fresh auth user; that user is then given an owner membership for this
 * tenant before the old owner's membership is demoted.
 */
export async function transferTenantOwnership(
  tenantId: string,
  input: { userId?: string; email?: string },
): Promise<{ error: string | null; newOwner: string | null }> {
  try {
    const { session, supabase } = await requireAdminContext();
    const owner = await currentTenantOwner(tenantId);
    if (!owner) return { error: "This client has no owner account.", newOwner: null };

    const email = input.email ? z.string().trim().toLowerCase().pipe(z.string().email()).safeParse(input.email) : null;
    if (input.email && !email?.success) {
      return { error: "Enter a valid email address for the new owner.", newOwner: null };
    }

    let newOwnerId: string;
    let newOwnerLabel: string;

    if (email?.success) {
      const admin = getAdminSupabase();
      if (!admin) throw new AppError("CRM_CONFIG_MISSING");

      const invited = await sendLoginInvite(admin, email.data);
      if (!invited.userId) {
        return { error: "The new owner was not invited. No user was created.", newOwner: null };
      }

      newOwnerId = invited.userId;
      newOwnerLabel = email.data;

      const assigned = await linkMembership(admin, {
        tenantId,
        userId: newOwnerId,
        role: "client_admin",
      });
      if (!assigned.ok) {
        return {
          error: `The invite was sent, but the account was not assigned. ${assigned.error.message}`,
          newOwner: null,
        };
      }
    } else {
      if (!input.userId) return { error: "Choose the new owner.", newOwner: null };
      if (input.userId === owner.id) {
        return { error: "That user is already the owner.", newOwner: null };
      }
      const target = await readTenantMember(tenantId, input.userId);

      const promoted = await supabase
        .from("tenant_members")
        .update({ role: "client_admin" })
        .eq("tenant_id", tenantId)
        .eq("user_id", input.userId);
      if (promoted.error) {
        return { error: `The new owner was not set. ${promoted.error.message}`, newOwner: null };
      }

      newOwnerId = input.userId;
      newOwnerLabel = target.email;
    }

    const demoted = await supabase
      .from("tenant_members")
      .update({ role: "client_user" })
      .eq("tenant_id", tenantId)
      .eq("user_id", owner.id);
    if (demoted.error) {
      return {
        error: `The new owner was set, but the old owner was not demoted. ${demoted.error.message}`,
        newOwner: null,
      };
    }

    await recordAuditOrThrow({
      tenantId,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: "admin.ownership_transferred",
      targetType: "user",
      targetId: newOwnerId,
      detail: { from: owner.email, to: newOwnerLabel },
    });

    revalidateClient(tenantId);
    return { error: null, newOwner: newOwnerLabel };
  } catch (cause) {
    return {
      error: cause instanceof AppError ? describeError(cause) : "Ownership was not transferred.",
      newOwner: null,
    };
  }
}
// ---------------------------------------------------------------------------
// Automations (spec §4.3)
// ---------------------------------------------------------------------------

export async function setTenantWorkflowsPaused(
  tenantId: string,
  paused: boolean,
): Promise<{ error: string | null }> {
  try {
    const { session, supabase } = await requireAdminContext();
    const parsed = z.boolean().safeParse(paused);
    if (!parsed.success) return { error: "Choose whether workflows are paused." };

    const { error } = await supabase
      .from("tenants")
      .update({ workflows_paused: parsed.data, updated_at: new Date().toISOString() })
      .eq("id", tenantId);
    if (error) return { error: `The workflows were not changed. ${error.message}` };

    await recordAuditOrThrow({
      tenantId,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: parsed.data ? "tenant.workflows_paused" : "tenant.workflows_resumed",
      targetType: "tenant",
      targetId: tenantId,
      detail: { paused: parsed.data },
    });

    revalidateClient(tenantId);
    return { error: null };
  } catch (cause) {
    return { error: cause instanceof AppError ? describeError(cause) : "The workflows were not changed." };
  }
}

export type FailedMessageRow = {
  id: string;
  channel: "sms" | "email";
  status: string;
  created_at: string;
};

export async function listFailedMessagesForAdmin(
  tenantId: string,
): Promise<{ error: string | null; messages: FailedMessageRow[] }> {
  try {
    const { supabase } = await requireAdminContext();
    const failed = await listFailedMessages(supabase, tenantId);
    if (!failed.ok) return { error: failed.error.message, messages: [] };

    return {
      error: null,
      messages: failed.data.map((row) => ({
        id: row.id,
        channel: row.channel as "sms" | "email",
        status: row.status,
        created_at: row.created_at,
      })),
    };
  } catch (cause) {
    return {
      error: cause instanceof AppError ? describeError(cause) : "The failed messages were not read.",
      messages: [],
    };
  }
}

/**
 * The same text goes to the same lead on the same channel. The new row is
 * created before the send so a provider failure has somewhere to be recorded,
 * and the result is written back on that row.
 */
export async function resendFailedMessage(
  tenantId: string,
  messageId: string,
): Promise<{ error: string | null }> {
  try {
    const { session, supabase } = await requireAdminContext();
    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const tenantResult = await getTenantById(supabase, tenantId);
    if (!tenantResult.ok) return { error: tenantResult.error.message };
    if (!tenantResult.data) throw new AppError("CRM_TENANT_NOT_FOUND");
    const tenant = tenantResult.data;

    const { data: original, error } = await supabase
      .from("messages")
      .select("id, channel, body, subject, status, contact_id")
      .eq("id", messageId)
      .eq("tenant_id", tenantId)
      .maybeSingle<{
        id: string;
        channel: "sms" | "email";
        body: string;
        subject: string | null;
        status: string;
        contact_id: string | null;
      }>();

    if (error) return { error: `The message was not read. ${error.message}` };
    if (!original) return { error: "That message is not in this client's account." };
    if (original.status !== "failed" && original.status !== "bounced") {
      return { error: "Only a failed or bounced message can be resent." };
    }
    if (!original.contact_id) return { error: "That message has no lead to send to." };

    const channel = original.channel;
    const { data: contact, error: contactError } = await supabase
      .from("contacts")
      .select(channel === "sms" ? "id, phone" : "id, email")
      .eq("tenant_id", tenantId)
      .eq("id", original.contact_id)
      .maybeSingle<{ id: string; phone?: string | null; email?: string | null }>();
    if (contactError) return { error: `The message was not read. ${contactError.message}` };

    const recipient = channel === "sms" ? contact?.phone : contact?.email;
    if (!recipient) {
      return {
        error:
          channel === "sms"
            ? "This lead has no phone number on file."
            : "This lead has no email address on file.",
      };
    }

    const from =
      channel === "sms"
        ? (tenant.phone_number ?? tenant.business_phone)
        : (tenant.contact_email ?? tenant.notify_email);
    if (!from) {
      return {
        error:
          channel === "sms"
            ? "This client has no sending number yet. Add one in their settings first."
            : "This client has no sending email yet. Add one in their settings first.",
      };
    }

    const providerName = channel === "sms" ? tenant.provider : "resend";
    const credential = await getTenantCredential(admin, tenantId, providerName);
    if (!credential) {
      return {
        error:
          channel === "sms"
            ? `This client has no ${tenant.provider === "twilio" ? "Twilio" : "Plivo"} credential saved.`
            : "This client has no Resend credential saved.",
      };
    }

    const claimed = await claimMailOutbox(admin, {
      tenantId,
      messageKey: `resent:${original.id}`,
      reason: "resend",
    });
    if (!claimed.ok) {
      await logHealthEvent(
        admin,
        new AppError("CRM_DATA_FAILED", {
          detail: { stage: "admin-message-resend-claim", reason: claimed.error.message },
        }),
        { tenantId, module: "mail" },
      );
      return { error: "The message was not resent. Try again." };
    }
    if (
      claimed.data.state === "sent" ||
      claimed.data.state === "in_flight" ||
      !claimed.data.outboxId
    ) {
      return { error: RESEND_ALREADY_GONE };
    }
    const outboxId = claimed.data.outboxId;
    const releaseClaim = async (error: string) => {
      const failed = await failMailOutbox(admin, {
        tenantId,
        outboxId,
        provider: providerName,
        error,
      });
      if (!failed.ok) {
        await logHealthEvent(
          admin,
          new AppError("CRM_DATA_FAILED", {
            detail: {
              stage: "admin-message-resend-release",
              reason: failed.error.message,
            },
          }),
          { tenantId, module: "mail" },
        );
      }
    };

    const created = await createResentMessage(supabase, tenantId, {
      contactId: original.contact_id,
      channel,
      body: original.body,
      subject: original.subject,
      resentFrom: original.id,
    });
    if (!created.ok) {
      await releaseClaim("message row not created");
      return { error: created.error.message };
    }

    try {
      const sent =
        channel === "sms"
          ? await sendBusinessSms(tenant, credential.value, {
              from,
              to: recipient,
              body: original.body,
            })
          : await sendEmail(credential.value, {
              from,
              to: recipient,
              subject: original.subject ?? `Message from ${tenant.business_name}`,
              body: original.body,
            });

      const completed = await completeMailOutbox(admin, {
        tenantId,
        outboxId,
        provider: providerName,
        providerMessageId: sent.providerMessageId ?? "",
      });
      if (!completed.ok) {
        await logHealthEvent(
          admin,
          new AppError("CRM_MAIL_SEND_FAILED", {
            detail: {
              stage: "admin-message-resend-record",
              outboxId,
              providerMessageId: sent.providerMessageId,
              reason: completed.error.message,
            },
          }),
          { tenantId, module: "mail" },
        );
      }

      await markMessageResult(supabase, created.data.id, {
        status: "sent",
        providerMessageId: sent.providerMessageId,
      });
    } catch (cause) {
      const reason = cause instanceof AppError ? describeError(cause) : "The provider rejected the send.";
      await releaseClaim(reason);
      await markMessageResult(supabase, created.data.id, { status: "failed", providerError: reason });

      await recordAuditOrThrow({
        tenantId,
        actorId: session.userId,
        actorRole: session.profile.role,
        action: "admin.message_resend_failed",
        targetType: "message",
        targetId: original.id,
        detail: { channel, reason },
      });

      return { error: `The message was not sent. ${reason}` };
    }

    await recordAuditOrThrow({
      tenantId,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: "admin.message_resent",
      targetType: "message",
      targetId: original.id,
      detail: { channel, contactId: original.contact_id, copyId: created.data.id },
    });

    revalidateClient(tenantId);
    return { error: null };
  } catch (cause) {
    return { error: cause instanceof AppError ? describeError(cause) : "The message was not resent." };
  }
}

/**
 * The test goes to the client's own number and email, through the client's own
 * providers, because the point is to prove that client's setup works. Both
 * channels are attempted; the error names the one that failed.
 */
export async function sendTestMessage(tenantId: string): Promise<{ error: string | null }> {
  try {
    const { session, supabase } = await requireAdminContext();
    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const tenantResult = await getTenantById(supabase, tenantId);
    if (!tenantResult.ok) return { error: tenantResult.error.message };
    if (!tenantResult.data) throw new AppError("CRM_TENANT_NOT_FOUND");
    const tenant = tenantResult.data;

    const body = `This is a test message from pr-axis for ${tenant.business_name}. Your messaging is working.`;
    const subject = `Test message for ${tenant.business_name}`;
    const failures: string[] = [];
    const phone = tenant.business_phone ?? tenant.contact_phone;
    const email = tenant.contact_email;

    if (phone) {
      const from = tenant.phone_number ?? tenant.business_phone;
      const credential = await getTenantCredential(admin, tenantId, tenant.provider);
      try {
        if (!from) throw new AppError("CRM_CONFIG_MISSING", { detail: { missing: ["sending number"] } });
        if (!credential) {
          throw new AppError("CRM_CONFIG_MISSING", {
            detail: { missing: [`${tenant.provider} credential`] },
          });
        }
        const created = await createTestMessage(supabase, tenantId, {
          channel: "sms",
          body,
          subject: null,
        });
        if (!created.ok) throw created.error;

        const sent = await sendBusinessSms(tenant, credential.value, { from, to: phone, body });
        await markMessageResult(supabase, created.data.id, {
          status: "sent",
          providerMessageId: sent.providerMessageId,
        });
      } catch (cause) {
        failures.push(
          `SMS: ${cause instanceof AppError ? describeError(cause) : "the provider rejected the send."}`,
        );
      }
    } else {
      failures.push("SMS: this client has no phone number on file.");
    }

    if (email) {
      const from = tenant.contact_email ?? tenant.notify_email;
      const credential = await getTenantCredential(admin, tenantId, "resend");
      try {
        if (!from) throw new AppError("CRM_CONFIG_MISSING", { detail: { missing: ["sending email"] } });
        if (!credential) {
          throw new AppError("CRM_CONFIG_MISSING", { detail: { missing: ["resend credential"] } });
        }
        const created = await createTestMessage(supabase, tenantId, {
          channel: "email",
          body,
          subject,
        });
        if (!created.ok) throw created.error;

        const sent = await sendEmail(credential.value, { from, to: email, subject, body });
        await markMessageResult(supabase, created.data.id, {
          status: "sent",
          providerMessageId: sent.providerMessageId,
        });
      } catch (cause) {
        failures.push(
          `Email: ${cause instanceof AppError ? describeError(cause) : "the provider rejected the send."}`,
        );
      }
    } else {
      failures.push("Email: this client has no contact email on file.");
    }

    await recordAuditOrThrow({
      tenantId,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: failures.length > 0 ? "admin.test_message_failed" : "admin.test_message_sent",
      targetType: "tenant",
      targetId: tenantId,
      detail: { failures },
    });

    if (failures.length > 0) {
      return { error: `The test did not reach every channel. ${failures.join(" ")}` };
    }

    revalidateClient(tenantId);
    return { error: null };
  } catch (cause) {
    return { error: cause instanceof AppError ? describeError(cause) : "The test message was not sent." };
  }
}

// ---------------------------------------------------------------------------
// Data (spec §4.4) and Integrations (spec §4.5)
// ---------------------------------------------------------------------------

const importInputSchema = z.object({
  tenantId: z.string().uuid(),
  headers: z.array(z.string().max(200)).min(1).max(20),
  rows: z.array(z.array(z.string().max(2000)).max(20)).max(500),
  mapping: z.record(
    z.string().max(200),
    z.enum(["name", "email", "phone", "notes", "skip"]),
  ),
});

type ImportArgs = {
  tenantId: string;
  headers: string[];
  rows: string[][];
  mapping: Record<string, "name" | "email" | "phone" | "notes" | "skip">;
};

function importArgs(input: unknown): { error: string | null; args: ImportArgs | null } {
  const parsed = importInputSchema.safeParse(input);
  if (!parsed.success) return { error: firstIssue(parsed.error), args: null };
  return { error: null, args: parsed.data };
}

/**
 * D-312 amendment (15 Dec 2026). The merge screen names each contact by the
 * email or phone the staff member types and gets one id back, or nothing. It
 * reads no contact name, email or phone row.
 */
export async function findContactByIdentityForAdmin(
  tenantId: string,
  identity: string,
): Promise<{ error: string | null; id: string | null }> {
  try {
    await requireAdminContext();
    const parsed = z
      .object({ tenantId: z.string().uuid(), identity: z.string().trim().min(3).max(254) })
      .safeParse({ tenantId, identity });
    if (!parsed.success) return { error: null, id: null };

    const found = await findTenantCustomerByIdentity(tenantId, parsed.data.identity);
    if (!found.ok) return { error: found.error.message, id: null };
    return { error: null, id: found.data?.id ?? null };
  } catch (cause) {
    return {
      error: cause instanceof AppError ? describeError(cause) : "The contact could not be found.",
      id: null,
    };
  }
}

export async function getMergeInfoForAdmin(
  tenantId: string,
  contactId: string,
): Promise<{ error: string | null; info: ContactMergeInfo | null }> {
  try {
    await requireAdminContext();
    const info = await getContactMergeInfo(tenantId, contactId);
    if (!info.ok) return { error: info.error.message, info: null };
    return { error: null, info: info.data };
  } catch (cause) {
    return {
      error: cause instanceof AppError ? describeError(cause) : "The contact could not be read.",
      info: null,
    };
  }
}

export async function previewContactImport(input: unknown): Promise<{
  error: string | null;
  report: ImportReport | null;
}> {
  const checked = importArgs(input);
  if (!checked.args) return { error: checked.error ?? "The file could not be checked.", report: null };
  const args = checked.args;

  try {
    await requireAdminContext();
    const result = await previewTenantContactImport(
      args.tenantId,
      args.headers,
      args.rows,
      args.mapping,
    );
    if (!result.ok) return { error: result.error.message, report: null };
    return { error: null, report: result.data };
  } catch (cause) {
    return {
      error: cause instanceof AppError ? describeError(cause) : "The file could not be checked.",
      report: null,
    };
  }
}

export async function importContacts(input: unknown): Promise<{
  error: string | null;
  report: ImportReport | null;
}> {
  const checked = importArgs(input);
  if (!checked.args) return { error: checked.error ?? "The contacts were not imported.", report: null };
  const args = checked.args;

  try {
    const { session } = await requireAdminContext();
    const result = await importTenantContactRows(
      args.tenantId,
      args.headers,
      args.rows,
      args.mapping,
    );
    if (!result.ok) return { error: result.error.message, report: null };

    await recordAuditOrThrow({
      tenantId: args.tenantId,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: "tenant.contacts_imported",
      targetType: "tenant",
      targetId: args.tenantId,
      detail: {
        imported: result.data.ready,
        skipped: result.data.skipped.length,
        rows: result.data.total,
      },
    });

    revalidateClient(args.tenantId);
    return { error: null, report: result.data };
  } catch (cause) {
    return {
      error: cause instanceof AppError ? describeError(cause) : "The contacts were not imported.",
      report: null,
    };
  }
}

export async function mergeContacts(
  tenantId: string,
  primaryContactId: string,
  duplicateContactId: string,
): Promise<{ error: string | null }> {
  try {
    const { session } = await requireAdminContext();
    const ids = z
      .object({ tenantId: z.string().uuid(), primary: z.string().uuid(), duplicate: z.string().uuid() })
      .safeParse({ tenantId, primary: primaryContactId, duplicate: duplicateContactId });
    if (!ids.success) return { error: firstIssue(ids.error) };

    const merged = await mergeTenantContacts(tenantId, primaryContactId, duplicateContactId);
    if (!merged.ok) return { error: merged.error.message };

    await recordAuditOrThrow({
      tenantId,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: "tenant.contacts_merged",
      targetType: "contact",
      targetId: primaryContactId,
      detail: { primaryContactId, duplicateContactId, ...merged.data },
    });

    revalidateClient(tenantId);
    return { error: null };
  } catch (cause) {
    return { error: cause instanceof AppError ? describeError(cause) : "The contacts were not merged." };
  }
}

/**
 * D-312. The staff member types the customer's full email address or phone
 * number, and the panel answers with one sentence whatever the value matches.
 * Nothing about the customer is read back to the screen.
 */
const NO_CUSTOMER =
  "No customer matches that email address or phone number.";

export async function deleteCustomerData(
  tenantId: string,
  identity: string,
): Promise<{ error: string | null }> {
  try {
    const { session } = await requireAdminContext();
    const parsed = z
      .object({ tenantId: z.string().uuid(), identity: z.string().trim().min(3).max(254) })
      .safeParse({ tenantId, identity });
    if (!parsed.success) return { error: NO_CUSTOMER };

    const found = await findTenantCustomerByIdentity(tenantId, parsed.data.identity);
    if (!found.ok) return { error: found.error.message };
    if (!found.data) return { error: NO_CUSTOMER };

    const removed = await deleteTenantCustomerData(tenantId, found.data.id);
    if (!removed.ok) return { error: removed.error.message };

    await recordAuditOrThrow({
      tenantId,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: "tenant.customer_data_deleted",
      targetType: "contact",
      targetId: found.data.id,
      detail: { contactId: found.data.id, ...removed.data },
    });

    revalidateClient(tenantId);
    return { error: null };
  } catch (cause) {
    return { error: cause instanceof AppError ? describeError(cause) : NO_CUSTOMER };
  }
}

export async function duplicateSetup(tenantId: string): Promise<{
  error: string | null;
  tenantId: string | null;
  link: string | null;
  code: string | null;
}> {
  try {
    const { session } = await requireAdminContext();
    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const duplicated = await duplicateTenantSetup(admin, tenantId, {
      actorId: session.userId,
      actorRole: session.profile.role,
    });
    if (!duplicated.ok) {
      return { error: duplicated.error.message, tenantId: null, link: null, code: null };
    }

    await recordAuditOrThrow({
      tenantId,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: "tenant.setup_duplicated",
      targetType: "tenant",
      targetId: duplicated.data.tenant.id,
      detail: { from: tenantId, slug: duplicated.data.tenant.slug },
    });

    revalidateClient(tenantId);
    return {
      error: null,
      tenantId: duplicated.data.tenant.id,
      link: duplicated.data.link,
      code: duplicated.data.invite.code,
    };
  } catch (cause) {
    return {
      error: cause instanceof AppError ? describeError(cause) : "The setup was not duplicated.",
      tenantId: null,
      link: null,
      code: null,
    };
  }
}

export async function resetIntegration(
  tenantId: string,
  integration: IntegrationId,
): Promise<{ error: string | null }> {
  try {
    const { session } = await requireAdminContext();
    const parsed = z
      .object({ tenantId: z.string().uuid(), integration: z.enum(["google", "stripe"]) })
      .safeParse({ tenantId, integration });
    if (!parsed.success) return { error: firstIssue(parsed.error) };

    const reset = await resetTenantIntegration(tenantId, integration);
    if (!reset.ok) return { error: reset.error.message };

    await recordAuditOrThrow({
      tenantId,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: "tenant.integration_reset",
      targetType: "tenant",
      targetId: tenantId,
      detail: { integration },
    });

    revalidateClient(tenantId);
    return { error: null };
  } catch (cause) {
    return { error: cause instanceof AppError ? describeError(cause) : "The integration was not reset." };
  }
}

// ---------------------------------------------------------------------------
// Billing (spec §4.6)
// ---------------------------------------------------------------------------

const invoiceCopySchema = z.object({
  tenantId: z.string().uuid(),
  invoiceId: z.string().uuid(),
});

export async function sendInvoiceCopyAction(
  input: unknown,
): Promise<{ error: string | null; email: string | null }> {
  const parsed = invoiceCopySchema.safeParse(input);
  if (!parsed.success) return { error: firstIssue(parsed.error), email: null };

  try {
    const { session } = await requireAdminContext();
    const sent = await sendInvoiceCopy(parsed.data.tenantId, parsed.data.invoiceId);
    if (!sent.ok) return { error: sent.error.message, email: null };

    await recordAuditOrThrow({
      tenantId: parsed.data.tenantId,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: "admin.invoice_copy_sent",
      targetType: "invoice",
      targetId: parsed.data.invoiceId,
      detail: { number: sent.data.number, email: sent.data.email },
    });

    return { error: null, email: sent.data.email };
  } catch (cause) {
    return {
      error: cause instanceof AppError ? describeError(cause) : "The invoice copy was not sent.",
      email: null,
    };
  }
}

export async function sendBillingPortalLinkAction(
  tenantId: string,
): Promise<{ error: string | null; email: string | null }> {
  try {
    const { session } = await requireAdminContext();
    const sent = await sendBillingPortalLink(tenantId);
    if (!sent.ok) return { error: sent.error.message, email: null };

    await recordAuditOrThrow({
      tenantId,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: "admin.billing_portal_sent",
      targetType: "tenant",
      targetId: tenantId,
      detail: { email: sent.data.email },
    });

    return { error: null, email: sent.data.email };
  } catch (cause) {
    return {
      error:
        cause instanceof AppError ? describeError(cause) : "The billing portal link was not sent.",
      email: null,
    };
  }
}

const markPaidSchema = z.object({
  tenantId: z.string().uuid(),
  invoiceId: z.string().uuid(),
  method: z.enum(PAYMENT_METHODS),
  note: z.string().trim().max(500, "The note is too long.").optional(),
});

export async function markInvoicePaidAction(
  input: unknown,
): Promise<{ error: string | null; number: string | null }> {
  const parsed = markPaidSchema.safeParse(input);
  if (!parsed.success) return { error: firstIssue(parsed.error), number: null };

  try {
    const { session } = await requireAdminContext();
    const marked = await markInvoicePaid(
      parsed.data.tenantId,
      parsed.data.invoiceId,
      parsed.data.method,
      parsed.data.note && parsed.data.note.length > 0 ? parsed.data.note : null,
    );
    if (!marked.ok) return { error: marked.error.message, number: null };

    await recordAuditOrThrow({
      tenantId: parsed.data.tenantId,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: "admin.invoice_marked_paid",
      targetType: "invoice",
      targetId: parsed.data.invoiceId,
      detail: { number: marked.data.number, method: parsed.data.method },
    });

    return { error: null, number: marked.data.number };
  } catch (cause) {
    return {
      error: cause instanceof AppError ? describeError(cause) : "The invoice was not marked paid.",
      number: null,
    };
  }
}

const planSchema = z.object({
  tenantId: z.string().uuid(),
  plan: z.enum(["starter", "crm_system", "full_automate"], { message: "Choose a plan." }),
});

export async function previewTenantPlanAction(
  input: unknown,
): Promise<{
  error: string | null;
  confirmation: string | null;
  downgrade: boolean;
  businessCount: number;
  readOnlyCount: number;
  seatsOver: number;
}> {
  const parsed = planSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error: firstIssue(parsed.error),
      confirmation: null,
      downgrade: false,
      businessCount: 0,
      readOnlyCount: 0,
      seatsOver: 0,
    };
  }
  try {
    await requireAdminContext();
    const preview = await previewTenantPlanChange(parsed.data.tenantId, parsed.data.plan);
    if (!preview.ok) {
      return {
        error: preview.error.message,
        confirmation: null,
        downgrade: false,
        businessCount: 0,
        readOnlyCount: 0,
        seatsOver: 0,
      };
    }
    return {
      error: null,
      confirmation: preview.data.confirmation,
      downgrade: preview.data.downgrade,
      businessCount: preview.data.businessCount,
      readOnlyCount: preview.data.readOnlyCount,
      seatsOver: preview.data.seatsOver,
    };
  } catch (cause) {
    return {
      error: cause instanceof AppError ? describeError(cause) : "The plan change could not be previewed.",
      confirmation: null,
      downgrade: false,
      businessCount: 0,
      readOnlyCount: 0,
      seatsOver: 0,
    };
  }
}

export async function changeTenantPlanAction(
  input: unknown,
): Promise<{ error: string | null; confirmation: string | null }> {
  const parsed = planSchema.safeParse(input);
  if (!parsed.success) return { error: firstIssue(parsed.error), confirmation: null };

  try {
    const { session } = await requireAdminContext();
    const changed = await changeTenantPlan(parsed.data.tenantId, parsed.data.plan);
    if (!changed.ok) return { error: changed.error.message, confirmation: null };

    await recordAuditOrThrow({
      tenantId: parsed.data.tenantId,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: "admin.plan_changed",
      targetType: "tenant",
      targetId: parsed.data.tenantId,
      detail: {
        from: changed.data.from,
        to: parsed.data.plan,
        enabled: changed.data.enabled,
        disabled: changed.data.disabled,
        business_count: changed.data.businessCount,
        read_only_count: changed.data.readOnlyCount,
        seats_over: changed.data.seatsOver,
        downgraded: changed.data.downgraded,
        confirmation: changed.data.confirmation,
      },
    });

    revalidateClient(parsed.data.tenantId);
    return { error: null, confirmation: changed.data.confirmation };
  } catch (cause) {
    return {
      error: cause instanceof AppError ? describeError(cause) : "The plan was not changed.",
      confirmation: null,
    };
  }
}

// ---------------------------------------------------------------------------
// Support (spec §4.7)
// ---------------------------------------------------------------------------

const messageClientSchema = z.object({
  tenantId: z.string().uuid(),
  channel: z.enum(["email", "sms", "whatsapp"]),
  subject: z.string().trim().max(200, "The subject is too long.").optional(),
  message: z
    .string()
    .trim()
    .min(1, "Write the message.")
    .max(4000, "The message is too long."),
});

const CHANNEL_LABEL = { email: "Email", sms: "SMS", whatsapp: "WhatsApp" } as const;

export async function messageTenantClient(
  input: unknown,
): Promise<{ error: string | null; contact: string | null; channel: string | null }> {
  const parsed = messageClientSchema.safeParse(input);
  if (!parsed.success) {
    return { error: firstIssue(parsed.error), contact: null, channel: null };
  }

  try {
    const { session, supabase } = await requireAdminContext();
    const tenantResult = await getTenantById(supabase, parsed.data.tenantId);
    if (!tenantResult.ok) return { error: tenantResult.error.message, contact: null, channel: null };
    if (!tenantResult.data) throw new AppError("CRM_TENANT_NOT_FOUND");
    const tenant = tenantResult.data;

    if (parsed.data.channel === "email" && !parsed.data.subject) {
      return { error: "Add a subject for an email.", contact: null, channel: null };
    }

    const channelLabel = CHANNEL_LABEL[parsed.data.channel];
    if (!(await platformChannelAvailability())[parsed.data.channel]) {
      return {
        error: `${channelLabel} is not set up on the platform yet. Add its provider settings, then send again.`,
        contact: null,
        channel: null,
      };
    }

    const to = parsed.data.channel === "email" ? tenant.contact_email : tenant.contact_phone;
    if (!to) {
      return {
        error:
          parsed.data.channel === "email"
            ? "This client has no contact email on file."
            : "This client has no contact phone on file.",
        contact: null,
        channel: null,
      };
    }

    await sendPlatformMessage({
      channel: parsed.data.channel,
      to,
      subject: parsed.data.subject ?? "",
      body: parsed.data.message,
    });

    await recordAuditOrThrow({
      tenantId: parsed.data.tenantId,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: "admin.client_messaged",
      targetType: "tenant",
      targetId: parsed.data.tenantId,
      detail: { channel: parsed.data.channel },
    });

    return { error: null, contact: to, channel: channelLabel };
  } catch (cause) {
    return {
      error: cause instanceof AppError ? describeError(cause) : "The message was not sent.",
      contact: null,
      channel: null,
    };
  }
}

export async function resetTenantOnboardingAction(
  tenantId: string,
): Promise<{ error: string | null; link: string | null; code: string | null }> {
  try {
    const { session } = await requireAdminContext();
    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const reset = await resetTenantOnboarding(admin, tenantId, {
      actorId: session.userId,
      actorRole: session.profile.role,
    });
    if (!reset.ok) return { error: reset.error.message, link: null, code: null };

    revalidateClient(tenantId);
    return { error: null, link: reset.data.link, code: reset.data.invite.code };
  } catch (cause) {
    return {
      error: cause instanceof AppError ? describeError(cause) : "Onboarding was not reset.",
      link: null,
      code: null,
    };
  }
}

const completeOnboardingSchema = z.object({
  tenantId: z.string().uuid(),
  businessName: z
    .string()
    .trim()
    .min(1, "Business name is required.")
    .max(120, "Business name is too long."),
  businessAddress: z.string().trim().max(200, "The address is too long.").optional(),
  timezone: z.string().trim().max(64).optional(),
  contactName: z
    .string()
    .trim()
    .min(1, "Contact name is required.")
    .max(120, "Contact name is too long."),
  contactEmail: z.string().trim().email("Enter a valid email address."),
  contactPhone: z.string().trim().max(20, "Phone number is too long.").optional(),
  businessPhone: z.string().trim().max(20, "Phone number is too long.").optional(),
  logoUrl: z.union([z.string().trim().url("Enter a valid URL."), z.literal("")]).optional(),
  brandColor: z
    .union([z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, "Enter a hex colour, e.g. #60a5fa."), z.literal("")])
    .optional(),
  missedCallCopy: z.string().trim().max(1000, "The message is too long."),
  instantReplyCopy: z.string().trim().max(1000, "The message is too long."),
});

export async function completeOnboardingForAdmin(
  input: unknown,
): Promise<{ error: string | null }> {
  const parsed = completeOnboardingSchema.safeParse(input);
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  try {
    const { session } = await requireAdminContext();
    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const data: AdminOnboardingInput = {
      businessName: parsed.data.businessName,
      businessAddress: parsed.data.businessAddress || null,
      timezone: parsed.data.timezone || null,
      contactName: parsed.data.contactName,
      contactEmail: parsed.data.contactEmail,
      contactPhone: parsed.data.contactPhone || null,
      businessPhone: parsed.data.businessPhone || null,
      logoUrl: parsed.data.logoUrl || null,
      brandColor: parsed.data.brandColor || null,
      missedCallCopy: parsed.data.missedCallCopy,
      instantReplyCopy: parsed.data.instantReplyCopy,
    };

    const saved = await completeOnboardingForTenant(
      admin,
      parsed.data.tenantId,
      data,
      { actorId: session.userId, actorRole: session.profile.role },
    );
    if (!saved.ok) return { error: saved.error.message };

    revalidateClient(parsed.data.tenantId);
    return { error: null };
  } catch (cause) {
    return {
      error: cause instanceof AppError ? describeError(cause) : "Onboarding was not completed.",
    };
  }
}

// ---------------------------------------------------------------------------
// Danger zone (spec §4.4.6)
// ---------------------------------------------------------------------------

export async function resetTenantDataAction(
  tenantId: string,
  confirmName: string,
): Promise<{ error: string | null; report: Record<string, number> | null }> {
  try {
    const { session, supabase } = await requireAdminContext();
    const tenantResult = await getTenantById(supabase, tenantId);
    if (!tenantResult.ok) return { error: tenantResult.error.message, report: null };
    if (!tenantResult.data) throw new AppError("CRM_TENANT_NOT_FOUND");

    if (confirmName.trim() !== tenantResult.data.business_name) {
      return { error: "Type the business name to confirm.", report: null };
    }

    const reset = await resetTenantData(tenantId);
    if (!reset.ok) return { error: reset.error.message, report: null };

    await recordAuditOrThrow({
      tenantId,
      actorId: session.userId,
      actorRole: session.profile.role,
      action: "tenant.data_reset",
      targetType: "tenant",
      targetId: tenantId,
      detail: { ...reset.data },
    });

    revalidateClient(tenantId);
    return { error: null, report: { ...reset.data } };
  } catch (cause) {
    return {
      error: cause instanceof AppError ? describeError(cause) : "The client data was not reset.",
      report: null,
    };
  }
}
