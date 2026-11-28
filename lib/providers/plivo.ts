import { AppError } from "@/lib/errors";
import type { SendResult, SmsRequest, TelephonyAdapter } from "./types";

/** Credential format: "authId:authToken", stored encrypted per tenant. */
function parseCredential(credential: string): { authId: string; authToken: string } {
  const [authId, authToken] = credential.split(":");
  if (!authId || !authToken) {
    throw new AppError("CRM_SMS_SEND_FAILED", {
      detail: { reason: "The Plivo credential is not in the format authId:authToken." },
    });
  }
  return { authId, authToken };
}

export const plivoAdapter: TelephonyAdapter = {
  id: "plivo",
  async sendSms(credential, request: SmsRequest): Promise<SendResult> {
    const { authId, authToken } = parseCredential(credential);
    const response = await fetch(`https://api.plivo.com/v1/Account/${authId}/Message/`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${authId}:${authToken}`).toString("base64")}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        src: request.from,
        dst: request.to,
        text: request.body,
      }),
    });

    const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;

    if (!response.ok) {
      throw new AppError("CRM_SMS_SEND_FAILED", {
        detail: {
          provider: "plivo",
          httpStatus: response.status,
          providerError: payload,
          to: request.to,
        },
      });
    }

    const messageId = (payload.message_uuid as string[] | undefined)?.[0] ?? null;
    return { providerMessageId: messageId };
  },
};
