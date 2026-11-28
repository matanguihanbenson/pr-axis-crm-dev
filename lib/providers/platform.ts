import "server-only";

import { AppError } from "@/lib/errors";
import { logHealthEvent } from "@/lib/errors/log";
import { resolveSetting, secretLastFour, type SettingSource } from "@/lib/db/systemSettings";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { plivoAdapter } from "./plivo";
import { sendEmail } from "./resend";
import { sendWhatsApp } from "./whatsapp";

export type PlatformChannel = "email" | "sms" | "whatsapp";

export const PLATFORM_RESEND_KEY = "resend_api_key";
export const PLATFORM_RESEND_ENV = "RESEND_API_KEY";

/**
 * Which channels the platform itself can send on. Email needs a Resend key and
 * a verified from address, SMS needs the platform Plivo account, WhatsApp needs
 * the Business Platform token and number id. The admin screens show SMS and
 * WhatsApp disabled until their provider is set up, so this is the one place
 * that decides.
 */
export async function platformChannelAvailability(): Promise<Record<PlatformChannel, boolean>> {
  return {
    email: Boolean((await getPlatformResendKey()) && process.env.PLATFORM_EMAIL_FROM),
    sms: Boolean(
      process.env.PLIVO_AUTH_ID &&
        process.env.PLIVO_AUTH_TOKEN &&
        process.env.PLIVO_FROM_NUMBER,
    ),
    whatsapp: Boolean(
      process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID,
    ),
  };
}

function requireEnv<N extends string>(names: readonly N[]): Record<N, string> {
  const missing = names.filter((name) => !process.env[name]);
  if (missing.length > 0) {
    throw new AppError("CRM_CONFIG_MISSING", {
      detail: {
        missing,
        fix: "Add the platform messaging variables to the server environment, then send again.",
      },
    });
  }
  return Object.fromEntries(names.map((name) => [name, process.env[name]])) as Record<N, string>;
}

export type PlatformMessage = {
  channel: PlatformChannel;
  to: string;
  subject: string;
  body: string;
};

/**
 * The platform's own Resend key, for mail the platform originates. A client's
 * automations use that client's key from tenant_credentials, never this one.
 */
export async function getPlatformResendKey(): Promise<string | null> {
  return (await resolveSetting(PLATFORM_RESEND_KEY, PLATFORM_RESEND_ENV)).value;
}

export async function getPlatformResendView(): Promise<{
  lastFour: string | null;
  source: SettingSource;
}> {
  const resolved = await resolveSetting(PLATFORM_RESEND_KEY, PLATFORM_RESEND_ENV);
  return { lastFour: secretLastFour(resolved.saved), source: resolved.source };
}

export type PlatformEmailResult =
  | { ok: true }
  | { ok: false; skipped: boolean; error: string };

/**
 * One send path for platform-originated mail. No key anywhere is a health
 * event, not a thrown error: the action that triggered the mail must complete.
 */
export async function sendPlatformEmail(
  to: string,
  subject: string,
  body: string,
): Promise<PlatformEmailResult> {
  const key = await getPlatformResendKey();
  if (!key) {
    await logHealthEvent(getAdminSupabase(), new AppError("CRM_RESEND_NOT_CONFIGURED"));
    return { ok: false, skipped: true, error: "Platform email is not configured." };
  }

  const from = process.env.PLATFORM_EMAIL_FROM;
  if (!from) {
    return { ok: false, skipped: true, error: "The platform from address is not configured." };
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

/** Sends exactly one email, to the admin, so the saved key is proven end to end. */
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

/**
 * One send path for every platform message (onboarding links, admin alerts).
 * A channel that is not configured throws CRM_CONFIG_MISSING rather than
 * silently dropping the message; platform email with no key is the one case
 * that skips and records a health event, because the key moved to Settings.
 */
export async function sendPlatformMessage(message: PlatformMessage): Promise<void> {
  if (message.channel === "email") {
    const result = await sendPlatformEmail(message.to, message.subject, message.body);
    if (!result.ok && !result.skipped) {
      throw new AppError("CRM_EMAIL_SEND_FAILED", { detail: { provider: "resend" } });
    }
    return;
  }

  if (message.channel === "sms") {
    const env = requireEnv(["PLIVO_AUTH_ID", "PLIVO_AUTH_TOKEN", "PLIVO_FROM_NUMBER"]);
    await plivoAdapter.sendSms(`${env.PLIVO_AUTH_ID}:${env.PLIVO_AUTH_TOKEN}`, {
      from: env.PLIVO_FROM_NUMBER,
      to: message.to,
      body: message.body,
    });
    return;
  }

  const env = requireEnv(["WHATSAPP_ACCESS_TOKEN", "WHATSAPP_PHONE_NUMBER_ID"]);
  await sendWhatsApp(
    { accessToken: env.WHATSAPP_ACCESS_TOKEN, phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID },
    { to: message.to, body: message.body },
  );
}
