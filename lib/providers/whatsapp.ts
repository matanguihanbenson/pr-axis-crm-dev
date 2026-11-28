import { AppError } from "@/lib/errors";
import type { SendResult } from "./types";

const GRAPH_VERSION = "v21.0";

type WhatsAppRequest = { to: string; body: string };

/**
 * WhatsApp Business Platform (Cloud API). Platform messages, not tenant ones:
 * the phone number id belongs to pr-axis, so it comes from the server env and
 * never from tenant data.
 */
export async function sendWhatsApp(
  credential: { accessToken: string; phoneNumberId: string },
  request: WhatsAppRequest,
): Promise<SendResult> {
  const response = await fetch(
    `https://graph.facebook.com/${GRAPH_VERSION}/${credential.phoneNumberId}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${credential.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: request.to.replace(/[^\d+]/g, ""),
        type: "text",
        text: { body: request.body },
      }),
    },
  );

  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;

  if (!response.ok) {
    throw new AppError("CRM_SMS_SEND_FAILED", {
      detail: {
        provider: "whatsapp",
        httpStatus: response.status,
        providerError: payload,
        to: request.to,
      },
    });
  }

  const messages = payload.messages as Array<{ id?: string }> | undefined;
  return { providerMessageId: messages?.[0]?.id ?? null };
}
