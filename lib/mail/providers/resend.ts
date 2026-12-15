import type { CleanMail } from "@/lib/mail/outbound";
import type { MailProvider, ProviderResult } from "./types";

const RESEND_URL = "https://api.resend.com/emails";

/**
 * The Resend adapter. It takes the fields Resend accepts, never the raw MIME,
 * and it never puts the key in a result, a log or an error.
 */
export function createResendProvider(input: {
  apiKey: string;
  baseUrl?: string;
  timeoutMs?: number;
}): MailProvider {
  const url = input.baseUrl ?? RESEND_URL;

  return {
    name: "resend",
    async send(message: CleanMail): Promise<ProviderResult> {
      try {
        const response = await fetch(url, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${input.apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: message.from,
            to: message.envelope.to,
            ...(message.envelope.cc.length > 0 ? { cc: message.envelope.cc } : {}),
            ...(message.envelope.bcc.length > 0 ? { bcc: message.envelope.bcc } : {}),
            subject: message.subjectText,
            text: message.text,
            ...(message.html === null ? {} : { html: message.html }),
            ...(message.replyTo === null ? {} : { reply_to: message.replyTo }),
            ...(Object.keys(message.headers).length === 0 ? {} : { headers: message.headers }),
            ...(message.attachments.length === 0
              ? {}
              : {
                  attachments: message.attachments.map((attachment) => ({
                    filename: attachment.filename,
                    content: Buffer.from(attachment.content).toString("base64"),
                    content_type: attachment.contentType,
                  })),
                }),
          }),
          signal: AbortSignal.timeout(input.timeoutMs ?? 10_000),
        });

        const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;

        if (!response.ok) {
          return { ok: false, reason: `http_${response.status}`, status: response.status };
        }

        const id = typeof payload.id === "string" ? payload.id : null;
        if (!id) return { ok: false, reason: "no_provider_id" };
        return { ok: true, providerMessageId: id };
      } catch {
        return { ok: false, reason: "network" };
      }
    },
  };
}
