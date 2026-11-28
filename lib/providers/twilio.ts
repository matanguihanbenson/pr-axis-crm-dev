import { AppError } from "@/lib/errors";
import type { SendResult, SmsRequest, TelephonyAdapter } from "./types";

/** Credential format: "accountSid:authToken", stored encrypted per tenant. */
function parseCredential(credential: string): { accountSid: string; authToken: string } {
  const [accountSid, authToken] = credential.split(":");
  if (!accountSid || !authToken) {
    throw new AppError("CRM_SMS_SEND_FAILED", {
      detail: { reason: "The Twilio credential is not in the format accountSid:authToken." },
    });
  }
  return { accountSid, authToken };
}

export const twilioAdapter: TelephonyAdapter = {
  id: "twilio",
  async sendSms(credential, request: SmsRequest): Promise<SendResult> {
    const { accountSid, authToken } = parseCredential(credential);
    const body = new URLSearchParams({
      To: request.to,
      From: request.from,
      Body: request.body,
    });

    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString("base64")}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body,
      },
    );

    const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;

    if (!response.ok) {
      throw new AppError("CRM_SMS_SEND_FAILED", {
        detail: {
          provider: "twilio",
          httpStatus: response.status,
          providerCode: payload.code,
          providerError: payload.message,
          to: request.to,
        },
      });
    }

    return { providerMessageId: (payload.sid as string | undefined) ?? null };
  },
};
