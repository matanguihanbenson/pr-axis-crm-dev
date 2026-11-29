import "server-only";

import { getPlatformResendKey, sendPlatformEmail } from "@/lib/email/resend";
import { AppError } from "@/lib/errors";
import { plivoAdapter } from "./plivo";
import { sendWhatsApp } from "./whatsapp";

export type PlatformChannel = "email" | "sms" | "whatsapp";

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
 * One send path for every platform message (onboarding links, approvals,
 * admin alerts). Every channel throws when the message did not leave, so no
 * caller can report success for a send that was skipped or refused.
 */
export async function sendPlatformMessage(message: PlatformMessage): Promise<void> {
  if (message.channel === "email") {
    const result = await sendPlatformEmail(message.to, message.subject, message.body);
    if (!result.ok) {
      if (result.skipped) {
        throw new AppError("CRM_RESEND_NOT_CONFIGURED", {
          detail: {
            missing: result.reason === "key" ? ["RESEND_API_KEY"] : ["PLATFORM_EMAIL_FROM"],
            reason: result.error,
          },
        });
      }
      throw new AppError("CRM_EMAIL_SEND_FAILED", {
        detail: { provider: "resend", reason: result.error },
      });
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
