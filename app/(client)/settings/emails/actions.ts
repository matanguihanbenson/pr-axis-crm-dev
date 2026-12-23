"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import {
  deleteEmailTemplate,
  duplicateEmailTemplate,
  saveEmailTemplate,
} from "@/lib/db/email-templates";
import { getSystemSetting } from "@/lib/db/systemSettings";
import {
  EMAIL_PREVIEW_SAMPLE,
  emailTemplateDraftSchema,
  emailTemplateFieldErrors,
  emailTemplatePreviewSchema,
  emailTemplateSaveSchema,
  mergeValues,
  missingMergeFields,
  unknownMergeTags,
  type EmailPreviewField,
  type EmailTemplateRecord,
} from "@/lib/email-templates";
import { EMAIL_IDENTITY_COPY, emailIdentitySchema } from "@/lib/email-identity";
import {
  EMAIL_IMAGE_BUCKET,
  EMAIL_IMAGE_COPY,
  validateEmailImageFile,
} from "@/lib/email-images";
import { AppError, toAppError } from "@/lib/errors";
import { failAction, logHealthEvent } from "@/lib/errors/log";
import { addSendingDomain, checkSendingDomain, readSendingDomainView } from "@/lib/mail/domain-check";
import { toSendingDomainView, type SendingDomainView } from "@/lib/mail/domain-view";
import { emailBusinessFacts } from "@/lib/mail/email-template-facts";
import { renderEmailTemplate } from "@/lib/mail/email-template-render";
import { sendEmailTemplateTest } from "@/lib/mail/email-template-test";
import { platformFromAddress, testEmailFieldError } from "@/lib/mail/test-message";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";
import { uploadTenantPublicImage } from "@/lib/tenant-images";

export type EmailTemplateSaveResult =
  | { ok: true; template: EmailTemplateRecord }
  | { ok: false; error: string; fields?: Record<string, string> };

export type EmailTemplatePreviewResult =
  | {
      ok: true;
      subject: string;
      html: string;
      text: string;
      unknownTags: string[];
      missingFields: EmailPreviewField[];
    }
  | { ok: false; error: string };

export type EmailTemplateDuplicateResult =
  | { ok: true; template: EmailTemplateRecord }
  | { ok: false; error: string };

export type EmailTemplateTestResult =
  | { ok: true; to: string }
  | { ok: false; error: string };

export type EmailIdentitySaveResult =
  | { ok: true }
  | { ok: false; error: string; fields?: Record<string, string> };

export type SendingDomainActionResult =
  | { ok: true; view: SendingDomainView | null }
  | { ok: false; error: string; view: SendingDomainView | null };

export type EmailImageUploadResult =
  | { ok: true; url: string }
  | { ok: false; error: string };

async function loadSendingDomainView(tenantId: string): Promise<SendingDomainView | null> {
  const admin = getAdminSupabase();
  if (!admin) return null;
  const view = await readSendingDomainView(admin, tenantId);
  return view ? toSendingDomainView(view) : null;
}

function firstMessage(fields: Record<string, string>): string {
  return Object.values(fields)[0] ?? "Check the template and try again.";
}

export async function saveEmailTemplateAction(input: unknown): Promise<EmailTemplateSaveResult> {
  let tenantId: string | null = null;
  try {
    const session = await getClientSession();
    if (!session.ok) return { ok: false, error: "Your session ended. Sign in and try again." };
    tenantId = session.data.tenant.id;
    if (!can(session.data.role, "settings.write")) {
      throw new AppError("CRM_UNAUTHORIZED", { detail: { reason: "Role cannot change email templates" } });
    }

    const parsed = emailTemplateSaveSchema.safeParse(input);
    if (!parsed.success) {
      const fields = emailTemplateFieldErrors(parsed.error);
      return { ok: false, error: firstMessage(fields), fields };
    }

    const supabase = await getServerSupabase();
    if (!supabase) throw new AppError("CRM_CONFIG_MISSING");

    const saved = await saveEmailTemplate(supabase, session.data.tenant.id, parsed.data);
    if (!saved.ok) {
      if (saved.error.detail.databaseCode === "23505") {
        const error = "You already have a template with this name.";
        return { ok: false, error, fields: { name: error } };
      }
      throw saved.error;
    }

    revalidatePath("/settings/emails");
    return { ok: true, template: saved.data };
  } catch (cause) {
    const error = toAppError(cause, "CRM_EMAIL_TEMPLATE_SAVE_FAILED");
    return {
      ok: false,
      error: await failAction(
        error,
        { tenantId, module: "settings" },
        "The email template was not saved. Check the fields, then try again.",
      ),
    };
  }
}

export async function duplicateEmailTemplateAction(
  id: unknown,
): Promise<EmailTemplateDuplicateResult> {
  let tenantId: string | null = null;
  try {
    const session = await getClientSession();
    if (!session.ok) return { ok: false, error: "Your session ended. Sign in and try again." };
    tenantId = session.data.tenant.id;
    if (!can(session.data.role, "settings.write")) {
      throw new AppError("CRM_UNAUTHORIZED", {
        detail: { reason: "Role cannot duplicate email templates" },
      });
    }

    const parsed = z.string().uuid().safeParse(id);
    if (!parsed.success) return { ok: false, error: "That email template is not available." };

    const supabase = await getServerSupabase();
    if (!supabase) throw new AppError("CRM_CONFIG_MISSING");

    const copied = await duplicateEmailTemplate(supabase, session.data.tenant.id, parsed.data);
    if (!copied.ok) {
      if (copied.error.detail.databaseCode === "23505") {
        return { ok: false, error: "You already have a template with this name." };
      }
      if (copied.error.code === "CRM_EMAIL_TEMPLATE_NOT_FOUND") {
        return { ok: false, error: "That email template is not available." };
      }
      throw copied.error;
    }

    revalidatePath("/settings/emails");
    return { ok: true, template: copied.data };
  } catch (cause) {
    const error = toAppError(cause, "CRM_EMAIL_TEMPLATE_SAVE_FAILED");
    return {
      ok: false,
      error: await failAction(
        error,
        { tenantId, module: "settings" },
        "The email template was not copied. Try again.",
      ),
    };
  }
}

export async function deleteEmailTemplateAction(id: unknown): Promise<{ ok: boolean; error?: string }> {
  let tenantId: string | null = null;
  try {
    const session = await getClientSession();
    if (!session.ok) return { ok: false, error: "Your session ended. Sign in and try again." };
    tenantId = session.data.tenant.id;
    if (!can(session.data.role, "settings.write")) {
      throw new AppError("CRM_UNAUTHORIZED", { detail: { reason: "Role cannot delete email templates" } });
    }

    const parsed = z.string().uuid().safeParse(id);
    if (!parsed.success) return { ok: false, error: "That email template is not available." };

    const supabase = await getServerSupabase();
    if (!supabase) throw new AppError("CRM_CONFIG_MISSING");
    const deleted = await deleteEmailTemplate(supabase, session.data.tenant.id, parsed.data);
    if (!deleted.ok) throw deleted.error;

    revalidatePath("/settings/emails");
    return { ok: true };
  } catch (cause) {
    const error = toAppError(cause, "CRM_EMAIL_TEMPLATE_SAVE_FAILED");
    return {
      ok: false,
      error: await failAction(
        error,
        { tenantId, module: "settings" },
        "The email template was not deleted. Try again.",
      ),
    };
  }
}

export async function previewEmailTemplateAction(
  input: unknown,
): Promise<EmailTemplatePreviewResult> {
  let tenantId: string | null = null;
  try {
    const session = await getClientSession();
    if (!session.ok) return { ok: false, error: "Your session ended. Sign in and try again." };
    tenantId = session.data.tenant.id;

    const parsed = emailTemplatePreviewSchema.safeParse(input);
    if (!parsed.success) {
      const fields = emailTemplateFieldErrors(parsed.error);
      return { ok: false, error: firstMessage(fields) };
    }

    const previewBusiness = {
      ...emailBusinessFacts(session.data.tenant),
      name: EMAIL_PREVIEW_SAMPLE.businessName,
    };
    const previewCustomer = {
      name: EMAIL_PREVIEW_SAMPLE.name,
      email: EMAIL_PREVIEW_SAMPLE.email,
    };
    const rendered = await renderEmailTemplate(parsed.data, previewBusiness, previewCustomer, {}, {
      markBlocks: true,
    });
    return {
      ok: true,
      ...rendered,
      unknownTags: unknownMergeTags(parsed.data),
      missingFields: missingMergeFields(
        parsed.data,
        mergeValues(previewBusiness, previewCustomer),
      ),
    };
  } catch (cause) {
    const error = toAppError(cause, "CRM_EMAIL_TEMPLATE_RENDER_FAILED");
    return {
      ok: false,
      error: await failAction(
        error,
        { tenantId, module: "settings" },
        "The email preview could not be built. Check the template and try again.",
      ),
    };
  }
}

export async function sendEmailTemplateTestAction(
  input: unknown,
): Promise<EmailTemplateTestResult> {
  let tenantId: string | null = null;
  try {
    const session = await getClientSession();
    if (!session.ok) return { ok: false, error: "Your session ended. Sign in and try again." };
    tenantId = session.data.tenant.id;
    if (!can(session.data.role, "settings.write")) {
      throw new AppError("CRM_UNAUTHORIZED", { detail: { reason: "Role cannot send an email template test" } });
    }

    const parsed = emailTemplateDraftSchema.safeParse(input);
    if (!parsed.success) {
      const fields = emailTemplateFieldErrors(parsed.error);
      return { ok: false, error: firstMessage(fields) };
    }

    const field = testEmailFieldError(session.data.email);
    if (field) return { ok: false, error: field };

    const { tenant } = session.data;
    const globalPaused = (await getSystemSetting("mail_global_paused")) === "true";
    if (tenant.workflows_paused || globalPaused) {
      return {
        ok: false,
        error: "Sending is paused for this business. Nothing was sent. Turn it back on, then try again.",
      };
    }

    const from = platformFromAddress();
    if (!from) {
      return {
        ok: false,
        error: "Test email is not set up yet. Ask pr-axis to add the sender address.",
      };
    }

    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const rendered = await renderEmailTemplate(parsed.data, emailBusinessFacts(tenant));
    const sent = await sendEmailTemplateTest(admin, {
      tenantId: tenant.id,
      businessName: tenant.business_name,
      from,
      to: session.data.email,
      subject: rendered.subject,
      text: rendered.text,
      html: rendered.html,
    });
    if (!sent.ok) return { ok: false, error: sent.message };

    return { ok: true, to: session.data.email };
  } catch (cause) {
    const error = toAppError(cause, "CRM_EMAIL_TEMPLATE_TEST_FAILED");
    return {
      ok: false,
      error: await failAction(
        error,
        { tenantId, module: "mail" },
        "The test email did not send. Check the sender address, then try again.",
      ),
    };
  }
}

export async function uploadEmailImageAction(formData: FormData): Promise<EmailImageUploadResult> {
  let tenantId: string | null = null;
  try {
    const session = await getClientSession();
    if (!session.ok) return { ok: false, error: "Your session ended. Sign in and try again." };
    tenantId = session.data.tenant.id;
    if (!can(session.data.role, "settings.write")) {
      return { ok: false, error: EMAIL_IMAGE_COPY.staffOnly };
    }

    const file = formData.get("image");
    if (!(file instanceof File)) return { ok: false, error: EMAIL_IMAGE_COPY.choose };
    const checked = validateEmailImageFile(file);
    if (!checked.ok) return { ok: false, error: checked.error };

    const admin = getAdminSupabase();
    if (!admin) return { ok: false, error: EMAIL_IMAGE_COPY.notConfigured };

    const path = `${tenantId}/emails/${crypto.randomUUID()}.${checked.extension}`;
    const url = await uploadTenantPublicImage(admin, {
      bucket: EMAIL_IMAGE_BUCKET,
      path,
      file,
    });
    if (!url) {
      const error = new AppError("CRM_DATA_FAILED", {
        detail: { stage: "email-image-upload", reason: "storage" },
      });
      return {
        ok: false,
        error: await failAction(error, { tenantId, module: "settings" }, EMAIL_IMAGE_COPY.failed),
      };
    }

    return { ok: true, url };
  } catch (cause) {
    const error = toAppError(cause, "CRM_EMAIL_TEMPLATE_SAVE_FAILED");
    return {
      ok: false,
      error: await failAction(
        error,
        { tenantId, module: "settings" },
        EMAIL_IMAGE_COPY.failed,
      ),
    };
  }
}

export async function saveSendingDomainAction(input: unknown): Promise<SendingDomainActionResult> {
  let tenantId: string | null = null;
  try {
    const session = await getClientSession();
    if (!session.ok) {
      return { ok: false, error: "Your session ended. Sign in and try again.", view: null };
    }
    tenantId = session.data.tenant.id;
    if (session.data.role !== "client_admin") {
      throw new AppError("CRM_UNAUTHORIZED", {
        detail: { reason: "Role cannot change the sending domain" },
      });
    }

    const payload =
      typeof input === "string" ? { domain: input } : input && typeof input === "object" ? input : {};
    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const saved = await addSendingDomain(admin, tenantId, payload);
    if (!saved.ok) {
      if (saved.reason === "config" || saved.reason === "store") {
        await logHealthEvent(
          admin,
          new AppError(
            saved.reason === "config" ? "CRM_MAIL_DOMAIN_NOT_CONFIGURED" : "CRM_MAIL_DOMAIN_SAVE_FAILED",
            { detail: { stage: "settings-email-domain-save", reason: saved.reason } },
          ),
          { tenantId, module: "mail" },
        );
      }
      return { ok: false, error: saved.message, view: await loadSendingDomainView(tenantId) };
    }

    revalidatePath("/settings");
    return { ok: true, view: await loadSendingDomainView(tenantId) };
  } catch (cause) {
    const error = toAppError(cause, "CRM_MAIL_DOMAIN_SAVE_FAILED");
    return {
      ok: false,
      error: await failAction(
        error,
        { tenantId, module: "mail" },
        "Only the business owner can change the sending domain.",
      ),
      view: tenantId ? await loadSendingDomainView(tenantId) : null,
    };
  }
}

export async function checkSendingDomainAction(): Promise<SendingDomainActionResult> {
  let tenantId: string | null = null;
  try {
    const session = await getClientSession();
    if (!session.ok) {
      return { ok: false, error: "Your session ended. Sign in and try again.", view: null };
    }
    tenantId = session.data.tenant.id;
    if (session.data.role !== "client_admin") {
      throw new AppError("CRM_UNAUTHORIZED", {
        detail: { reason: "Role cannot check the sending domain" },
      });
    }

    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const result = await checkSendingDomain(admin, tenantId);
    const view = await loadSendingDomainView(tenantId);
    if (!result.ok) {
      if (result.reason === "store") {
        await logHealthEvent(
          admin,
          new AppError("CRM_MAIL_DOMAIN_SAVE_FAILED", {
            detail: { stage: "settings-email-domain-check", reason: result.reason },
          }),
          { tenantId, module: "mail" },
        );
      }
      return { ok: false, error: result.message, view };
    }

    revalidatePath("/settings");
    return { ok: true, view };
  } catch (cause) {
    const error = toAppError(cause, "CRM_MAIL_DOMAIN_CHECK_FAILED");
    return {
      ok: false,
      error: await failAction(
        error,
        { tenantId, module: "mail" },
        "Only the business owner can check the sending domain.",
      ),
      view: tenantId ? await loadSendingDomainView(tenantId) : null,
    };
  }
}

export async function saveEmailIdentityAction(
  input: unknown,
): Promise<EmailIdentitySaveResult> {
  let tenantId: string | null = null;
  try {
    const session = await getClientSession();
    if (!session.ok) return { ok: false, error: "Your session ended. Sign in and try again." };
    tenantId = session.data.tenant.id;
    if (!can(session.data.role, "settings.write")) {
      return { ok: false, error: EMAIL_IDENTITY_COPY.staffOnly };
    }

    const parsed = emailIdentitySchema.safeParse(input);
    if (!parsed.success) {
      const fields: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        fields[key] ??= issue.message;
      }
      return {
        ok: false,
        error: fields.replyTo ?? "Check the email settings, then try again.",
        fields,
      };
    }

    const supabase = await getServerSupabase();
    if (!supabase) throw new AppError("CRM_CONFIG_MISSING");

    const { error } = await supabase.rpc("save_email_identity", {
      p_tenant_id: session.data.tenant.id,
      p_sender_name: parsed.data.senderName,
      p_reply_to: parsed.data.replyTo,
      p_signature: parsed.data.signature,
    });
    if (error) {
      if (error.code === "22023") {
        const message = EMAIL_IDENTITY_COPY.invalidReplyTo;
        return { ok: false, error: message, fields: { replyTo: message } };
      }
      throw new AppError("CRM_SETTINGS_SAVE_FAILED", { detail: { databaseCode: error.code } });
    }

    revalidatePath("/settings/emails");
    return { ok: true };
  } catch (cause) {
    const error = toAppError(cause, "CRM_SETTINGS_SAVE_FAILED");
    return {
      ok: false,
      error: await failAction(
        error,
        { tenantId, module: "settings" },
        EMAIL_IDENTITY_COPY.saveFailed,
      ),
    };
  }
}
