import { AppError } from "@/lib/errors";
import type { EmailRequest, SendResult } from "./types";

/**
 * Email through the tenant's own Resend account. The sending domain belongs to
 * the client, so the credential and the from address are tenant data.
 */
export async function sendEmail(
  credential: string,
  request: EmailRequest,
): Promise<SendResult> {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${credential}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: request.from,
      to: [request.to],
      subject: request.subject,
      text: request.body,
    }),
  });

  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;

  if (!response.ok) {
    throw new AppError("CRM_EMAIL_SEND_FAILED", {
      detail: {
        provider: "resend",
        httpStatus: response.status,
        providerError: payload,
        to: request.to,
      },
    });
  }

  return { providerMessageId: (payload.id as string | undefined) ?? null };
}
