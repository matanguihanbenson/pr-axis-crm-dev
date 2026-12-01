import "server-only";

import { AppError } from "@/lib/errors";
import { logHealthEvent } from "@/lib/errors/log";
import { resolveSecretSetting, secretLastFour, type SettingSource } from "@/lib/db/systemSettings";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { sendEmail } from "@/lib/providers/resend";

export const PLATFORM_RESEND_KEY = "resend_api_key";
export const PLATFORM_RESEND_ENV = "RESEND_API_KEY";

/**
 * The platform's own Resend key, for mail the platform originates. A client's
 * automations use that client's key from tenant_credentials, never this one.
 */
export async function getPlatformResendKey(): Promise<string | null> {
  return (await resolveSecretSetting(PLATFORM_RESEND_KEY, PLATFORM_RESEND_ENV)).value;
}

export async function getPlatformResendView(): Promise<{
  lastFour: string | null;
  source: SettingSource;
}> {
  const resolved = await resolveSecretSetting(PLATFORM_RESEND_KEY, PLATFORM_RESEND_ENV);
  return { lastFour: secretLastFour(resolved.saved), source: resolved.source };
}

export type PlatformEmailResult =
  | { ok: true }
  | { ok: false; skipped: true; reason: "key" | "from"; error: string }
  | { ok: false; skipped: false; error: string };

/**
 * A skip is returned as a failure, never as success: no key and no from
 * address both mean the mail did not leave, so the caller must fail the action
 * that promised it. The missing key is still recorded as a health event.
 */
export async function sendPlatformEmail(
  to: string,
  subject: string,
  body: string,
): Promise<PlatformEmailResult> {
  const key = await getPlatformResendKey();
  if (!key) {
    await logHealthEvent(getAdminSupabase(), new AppError("CRM_RESEND_NOT_CONFIGURED"));
    return {
      ok: false,
      skipped: true,
      reason: "key",
      error: "No platform Resend key is configured.",
    };
  }

  const from = process.env.PLATFORM_EMAIL_FROM;
  if (!from) {
    return {
      ok: false,
      skipped: true,
      reason: "from",
      error: "PLATFORM_EMAIL_FROM is not set.",
    };
  }

  try {
    await sendEmail(key, { from, to, subject, body });
    return { ok: true };
  } catch (cause) {
    return {
      ok: false,
      skipped: false,
      error: cause instanceof AppError ? cause.message : "Resend rejected the send.",
    };
  }
}

export type PlatformKeyTestResult = { ok: boolean; status: number | null };

/** Sends exactly one email, to the admin, so the typed key is proven end to end. */
export async function testPlatformResendKey(
  apiKey: string,
  to: string,
): Promise<PlatformKeyTestResult> {
  const from = process.env.PLATFORM_EMAIL_FROM;
  if (!from) return { ok: false, status: null };

  try {
    await sendEmail(apiKey, {
      from,
      to,
      subject: "pr-axis CRM test email",
      body: "This is a test email from the pr-axis CRM platform. If you can read this, the Resend key works.",
    });
    return { ok: true, status: 200 };
  } catch (cause) {
    const status =
      cause instanceof AppError && typeof cause.detail?.httpStatus === "number"
        ? cause.detail.httpStatus
        : null;
    return { ok: false, status };
  }
}
