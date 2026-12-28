"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { AppError, databaseErrorDetail, toAppError } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import { setCustomerInvoicePaymentInstructions } from "@/lib/db/customer-invoice-payment-instructions";
import {
  clearWebsiteFormToken,
  saveWebsiteFormPageName,
  saveWebsiteFormToken,
} from "@/lib/db/website-form";
import {
  PAGE_NAME,
  WEBSITE_FORM,
  pageNameProblem,
  websiteFormLink,
} from "@/lib/website-form";
import { INVOICE_PAY_INSTRUCTIONS } from "@/lib/invoice-words";
import { readTaxPercent } from "@/lib/db/tax-set-aside";
import { writeModuleConfig } from "@/lib/db/module-config";
import { parseTaxPercent, TAX_SET_ASIDE_COPY, TAX_SET_ASIDE_KEY } from "@/lib/tax-set-aside";
import { parsePriceToCents } from "@/lib/services-words";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";
import { defaultBrandColor } from "@/lib/themes";
import { firstIssue, tenantSettingsSchema } from "@/lib/utils/validation";
import type { SettingsState } from "@/lib/forms/states";

export async function saveHowToPayAction(instructions: string): Promise<{ error: string | null }> {
  let tenantId: string | undefined;
  try {
    const session = await getClientSession();
    if (!session.ok) throw session.error;
    tenantId = session.data.tenant.id;
    if (session.data.role !== "client_admin") {
      throw new AppError("CRM_UNAUTHORIZED", {
        detail: { reason: "Only the business owner can change how to pay" },
      });
    }

    const parsed = z
      .string()
      .trim()
      .max(INVOICE_PAY_INSTRUCTIONS.maxLength)
      .safeParse(instructions);
    if (!parsed.success) return { error: INVOICE_PAY_INSTRUCTIONS.tooLong };

    const supabase = await getServerSupabase();
    if (!supabase) throw new AppError("CRM_CONFIG_MISSING");

    const saved = await setCustomerInvoicePaymentInstructions(
      supabase,
      tenantId,
      parsed.data,
    );
    if (!saved.ok) throw saved.error;

    revalidatePath("/settings");
    revalidatePath("/reports");
    revalidatePath("/invoices");
    revalidatePath("/invoices/[id]", "page");
    return { error: null };
  } catch (cause) {
    const error = toAppError(cause, "CRM_SETTINGS_SAVE_FAILED");
    const message = await failAction(
      error,
      { tenantId, module: "settings" },
      INVOICE_PAY_INSTRUCTIONS.failed,
    );
    return {
      error: error.code === "CRM_UNAUTHORIZED" ? INVOICE_PAY_INSTRUCTIONS.ownerOnly : message,
    };
  }
}

export async function updateSettingsAction(
  _previous: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  let tenantId: string | null = null;
  try {
    const session = await getClientSession();
    if (!session.ok) throw session.error;
    tenantId = session.data.tenant.id;
    if (!can(session.data.role, "settings.write")) {
      throw new AppError("CRM_UNAUTHORIZED", { detail: { reason: "Role cannot change settings" } });
    }

    const workWord = formData.get("workWord");
    const hasLogo = formData.has("logoUrl");
    const businessAddress = formData.has("businessAddress")
      ? String(formData.get("businessAddress") ?? "")
      : (session.data.tenant.business_address ?? "");
    const timezone = formData.has("timezone")
      ? String(formData.get("timezone") ?? "")
      : (session.data.tenant.timezone ?? "");
    const currencyCode = formData.has("currencyCode")
      ? String(formData.get("currencyCode") ?? "").trim().toUpperCase()
      : (session.data.tenant.currency_code ?? "");
    const parsed = tenantSettingsSchema.safeParse({
      businessName: formData.get("businessName"),
      currencyCode,
      contactName: formData.get("contactName") ?? "",
      contactEmail: formData.get("contactEmail") ?? "",
      contactPhone: formData.get("contactPhone") ?? "",
      notifyEmail: formData.get("notifyEmail") ?? "",
      notifyPhone: formData.get("notifyPhone") ?? "",
      bookingLink: formData.get("bookingLink") ?? "",
      reviewLink: formData.get("reviewLink") ?? "",
      businessAddress,
      timezone,
      ...(hasLogo ? { logoUrl: String(formData.get("logoUrl") ?? "") } : {}),
      brandColor: formData.get("brandColor") ?? defaultBrandColor,
      ...(workWord ? { workWord } : {}),
    });

    if (!parsed.success) {
      const fields: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        fields[key] ??= issue.message;
      }
      return { error: firstIssue(parsed.error), notice: null, fields };
    }

    const rateTyped = String(formData.get("hourlyRate") ?? "").trim();
    const rateCents = rateTyped === "" ? null : parsePriceToCents(rateTyped);
    if (rateTyped !== "" && (rateCents === null || rateCents > 100000000)) {
      const message = "Type the hourly rate like 45.00.";
      return { error: message, notice: null, fields: { hourlyRate: message } };
    }

    const taxTyped = String(formData.get("taxPercent") ?? "").trim();
    const taxPercent = parseTaxPercent(taxTyped);
    if (taxTyped !== "" && taxPercent === null) {
      const message = TAX_SET_ASIDE_COPY.invalid;
      return { error: message, notice: null, fields: { taxPercent: message } };
    }

    const nextCurrency = parsed.data.currencyCode ?? "";
    const currentCurrency = session.data.tenant.currency_code ?? "";
    const currencyChanged = nextCurrency !== currentCurrency;
    if (currencyChanged && session.data.role !== "client_admin") {
      const message = "Only the business owner can change the currency.";
      return { error: message, notice: null, fields: { currencyCode: message } };
    }

    const supabase = await getServerSupabase();
    if (!supabase) throw new AppError("CRM_CONFIG_MISSING");
    const admin = hasLogo ? getAdminSupabase() : null;
    if (hasLogo && !admin) throw new AppError("CRM_CONFIG_MISSING");

    const { error } = await supabase.rpc("update_tenant_settings", {
      p_tenant_id: session.data.tenant.id,
      p_business_name: parsed.data.businessName,
      p_contact_name: parsed.data.contactName ?? "",
      p_contact_email: parsed.data.contactEmail,
      p_contact_phone: parsed.data.contactPhone,
      p_notify_email: parsed.data.notifyEmail,
      p_notify_phone: parsed.data.notifyPhone,
      p_booking_link: parsed.data.bookingLink,
      p_review_link: parsed.data.reviewLink ?? "",
      p_brand_color: parsed.data.brandColor,
      p_business_address: parsed.data.businessAddress ?? "",
      p_business_phone: session.data.tenant.business_phone ?? "",
      p_message_name: session.data.tenant.message_name ?? "",
      p_timezone: parsed.data.timezone ?? "",
      p_work_word: parsed.data.workWord ?? null,
    });

    if (error) {
      throw new AppError("CRM_SETTINGS_SAVE_FAILED", { detail: databaseErrorDetail(error) });
    }

    if (currencyChanged) {
      const { error: currencyError } = await supabase.rpc("set_tenant_currency", {
        p_code: nextCurrency,
      });
      if (currencyError) {
        throw new AppError("CRM_SETTINGS_SAVE_FAILED", { detail: databaseErrorDetail(currencyError) });
      }
    }

    const currentRate = session.data.tenant.hourly_rate_cents ?? null;
    if (rateCents !== currentRate) {
      const writer = admin ?? supabase;
      const { error: rateError } = await writer
        .from("tenants")
        .update({ hourly_rate_cents: rateCents, updated_at: new Date().toISOString() })
        .eq("id", session.data.tenant.id);
      if (rateError) {
        throw new AppError("CRM_SETTINGS_SAVE_FAILED", { detail: databaseErrorDetail(rateError) });
      }
    }

    const currentTax = await readTaxPercent(supabase, session.data.tenant.id);
    if (!currentTax.ok) throw currentTax.error;
    if (taxPercent !== currentTax.data) {
      const configWriter = getAdminSupabase();
      if (!configWriter) throw new AppError("CRM_CONFIG_MISSING");
      const saved = await writeModuleConfig(
        configWriter,
        session.data.tenant.id,
        TAX_SET_ASIDE_KEY,
        taxPercent,
      );
      if (!saved.ok) throw saved.error;
    }

    if (hasLogo && admin) {
      const { error: logoError } = await admin
        .from("tenants")
        .update({ logo_url: parsed.data.logoUrl || null, updated_at: new Date().toISOString() })
        .eq("id", session.data.tenant.id);
      if (logoError) {
        throw new AppError("CRM_SETTINGS_SAVE_FAILED", { detail: databaseErrorDetail(logoError) });
      }
    }

    revalidatePath("/settings");
    revalidatePath("/dashboard");
    revalidatePath("/calendar");
    revalidatePath("/booking");
    return { error: null, notice: "Your settings are saved.", fields: {} };
  } catch (cause) {
    const error = toAppError(cause, "CRM_SETTINGS_SAVE_FAILED");
    return {
      error: await failAction(
        error,
        { tenantId, module: "settings" },
        "Your settings could not be saved. Check the fields, then try again.",
      ),
      notice: null,
      fields: {},
    };
  }
}

/** The website form link, made once for the business and then reused. */
export async function createWebsiteFormLinkAction(): Promise<{
  link?: string;
  error?: string;
}> {
  let tenantId: string | undefined;
  try {
    const session = await getClientSession();
    if (!session.ok) throw session.error;
    tenantId = session.data.tenant.id;
    if (session.data.role !== "client_admin") {
      throw new AppError("CRM_UNAUTHORIZED", { detail: { reason: "Only the owner can make the form link" } });
    }
    const supabase = await getServerSupabase();
    if (!supabase) throw new AppError("CRM_CONFIG_MISSING");

    const token = randomBytes(24).toString("hex");
    const saved = await saveWebsiteFormToken(supabase, tenantId, token);
    if (!saved.ok) throw saved.error;
    if (!saved.data) return { error: WEBSITE_FORM.linkFailed };

    revalidatePath("/settings/integrations");
    return { link: websiteFormLink(saved.data) };
  } catch (cause) {
    const error = toAppError(cause, "CRM_SETTINGS_SAVE_FAILED");
    return {
      error: await failAction(error, { tenantId, module: "settings" }, WEBSITE_FORM.linkFailed),
    };
  }
}

/**
 * The page name is checked here and again on the public page. The unique index
 * is the last word, so a name another business saved a moment ago is refused.
 */
export async function saveWebsiteFormPageNameAction(
  pageName: string,
): Promise<{ error: string | null; pageName?: string | null }> {
  let tenantId: string | undefined;
  try {
    const session = await getClientSession();
    if (!session.ok) throw session.error;
    tenantId = session.data.tenant.id;
    if (session.data.role !== "client_admin") {
      throw new AppError("CRM_UNAUTHORIZED", {
        detail: { reason: "Only the owner can change the page name" },
      });
    }

    const name = pageName.trim();
    const problem = name ? pageNameProblem(name) : null;
    if (problem) return { error: problem };

    const supabase = await getServerSupabase();
    if (!supabase) throw new AppError("CRM_CONFIG_MISSING");

    const saved = await saveWebsiteFormPageName(supabase, tenantId, name || null);
    if (!saved.ok) {
      const reason =
        typeof saved.error.detail?.reason === "string" ? saved.error.detail.reason : "";
      if (reason === "page_name_taken") return { error: PAGE_NAME.taken };
      return { error: await failAction(saved.error, { tenantId, module: "settings" }, PAGE_NAME.failed) };
    }

    revalidatePath("/settings/integrations");
    if (name) revalidatePath(`/book/${name}`);
    return { error: null, pageName: saved.data };
  } catch (cause) {
    const error = toAppError(cause, "CRM_SETTINGS_SAVE_FAILED");
    return {
      error: await failAction(error, { tenantId, module: "settings" }, PAGE_NAME.failed),
    };
  }
}

/** Turning the form off removes the token, so the old link matches nothing. */
export async function turnOffWebsiteFormAction(): Promise<{ error: string | null }> {
  let tenantId: string | undefined;
  try {
    const session = await getClientSession();
    if (!session.ok) throw session.error;
    tenantId = session.data.tenant.id;
    if (session.data.role !== "client_admin") {
      throw new AppError("CRM_UNAUTHORIZED", { detail: { reason: "Only the owner can turn the form off" } });
    }
    const supabase = await getServerSupabase();
    if (!supabase) throw new AppError("CRM_CONFIG_MISSING");

    const cleared = await clearWebsiteFormToken(supabase, tenantId);
    if (!cleared.ok) throw cleared.error;

    revalidatePath("/settings/integrations");
    return { error: null };
  } catch (cause) {
    const error = toAppError(cause, "CRM_SETTINGS_SAVE_FAILED");
    return {
      error: await failAction(error, { tenantId, module: "settings" }, WEBSITE_FORM.offFailed),
    };
  }
}
