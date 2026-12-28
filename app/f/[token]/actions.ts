"use server";

import { headers } from "next/headers";
import { after } from "next/server";
import { resolveClientIp } from "@/lib/auth/client-ip";
import { getTurnstileConfig, verifyTurnstile } from "@/lib/auth/turnstile";
import { recordRequestAttempt } from "@/lib/db/request-attempts";
import { getWebsiteFormBusiness, submitWebsiteForm } from "@/lib/db/website-form";
import { failAction } from "@/lib/errors/log";
import { sendNewLeadNotice } from "@/lib/mail/lead-notice";
import { toAppError } from "@/lib/errors";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { enforcePublicAbuseLimit } from "@/lib/security/public-abuse";
import { abuseLimitMessage } from "@/lib/security/public-limits";
import { WEBSITE_FORM, websiteFormSchema, type WebsiteFormInput } from "@/lib/website-form";

export type WebsiteFormResult = { sent: boolean; error: string | null };

const TOKEN_BUDGET = { scope: "public-website-form-token", limit: 10, windowSeconds: 10 * 60 } as const;

/** The bio page takes one message a minute from one visitor. */
const PAGE_BUDGET = { scope: "public-booking-page", limit: 1, windowSeconds: 60 } as const;

/**
 * One visitor's message. The token names the business, so the body never does.
 * The checks run before the lead writer: the honeypot, the field caps, the
 * address budget, the per-token budget and the CAPTCHA when it is set up.
 */
export async function submitWebsiteFormAction(
  input: WebsiteFormInput,
): Promise<WebsiteFormResult> {
  const parsed = websiteFormSchema.safeParse(input);
  if (!parsed.success) {
    return { sent: false, error: WEBSITE_FORM.tooLong };
  }
  if ((parsed.data.company ?? "").trim()) {
    return { sent: false, error: WEBSITE_FORM.spam };
  }

  const admin = getAdminSupabase();
  if (!admin) return { sent: false, error: WEBSITE_FORM.unavailable };

  const business = await getWebsiteFormBusiness(admin, parsed.data.token);
  if (!business.ok || !business.data) {
    return { sent: false, error: WEBSITE_FORM.unavailable };
  }

  const ip = resolveClientIp(await headers());
  const addressBudget = await enforcePublicAbuseLimit("websiteForm", ip);
  if (!addressBudget.ok) {
    return { sent: false, error: abuseLimitMessage(addressBudget.retryAfterSeconds) };
  }
  const fromPage = parsed.data.via === "page";
  if (fromPage) {
    const pageBudget = await recordRequestAttempt(
      PAGE_BUDGET.scope,
      `${ip}:${parsed.data.token}`,
      PAGE_BUDGET.limit,
      PAGE_BUDGET.windowSeconds,
    );
    if (!pageBudget.ok) return { sent: false, error: WEBSITE_FORM.refused };
    if (!pageBudget.data.allowed) {
      return { sent: false, error: abuseLimitMessage(60) };
    }
  }
  const tokenBudget = await recordRequestAttempt(
    TOKEN_BUDGET.scope,
    `${ip}:${parsed.data.token}`,
    TOKEN_BUDGET.limit,
    TOKEN_BUDGET.windowSeconds,
  );
  if (!tokenBudget.ok) {
    return { sent: false, error: abuseLimitMessage(60) };
  }
  if (!tokenBudget.data.allowed) {
    return {
      sent: false,
      error: abuseLimitMessage(
        tokenBudget.data.retryAfterSeconds > 0 ? tokenBudget.data.retryAfterSeconds : 60,
      ),
    };
  }

  // A business with no Turnstile keys still gets a working form.
  const captcha = await getTurnstileConfig();
  if (captcha.siteKey && captcha.secretKey) {
    const passed = await verifyTurnstile(parsed.data.turnstileToken ?? "", ip);
    if (!passed) return { sent: false, error: WEBSITE_FORM.spam };
  }

  const tenantId = business.data.id;
  try {
    const saved = await submitWebsiteForm(admin, tenantId, {
      name: parsed.data.name,
      email: parsed.data.email,
      phone: parsed.data.phone?.trim() || null,
      message: parsed.data.message ?? null,
      source: fromPage ? "booking_page" : "form",
    });
    if (!saved.ok) {
      await failAction(saved.error, { tenantId, module: "leads" });
      return { sent: false, error: WEBSITE_FORM.refused };
    }
    // The lead is saved first. The notice runs after the reply, so the visitor
    // never waits on mail; a failed send records itself on the lead.
    if (fromPage) {
      after(async () => {
        try {
          await sendNewLeadNotice(admin, {
            tenantId,
            leadId: saved.data.leadId,
            leadName: saved.data.leadName,
            leadEmail: saved.data.leadEmail,
            leadNote: saved.data.leadNote,
          });
        } catch (cause) {
          await failAction(toAppError(cause, "CRM_MAIL_SEND_FAILED"), {
            tenantId,
            module: "mail",
          });
        }
      });
    }
    return { sent: true, error: null };
  } catch (cause) {
    const error = toAppError(cause, "CRM_CONTACT_SAVE_FAILED");
    await failAction(error, { tenantId, module: "leads" });
    return { sent: false, error: WEBSITE_FORM.refused };
  }
}
