import type { CleanMail } from "@/lib/mail/outbound";

/** One provider answer. A refusal names a reason the caller can act on. */
export type ProviderResult =
  | { ok: true; providerMessageId: string }
  | { ok: false; reason: string; status?: number };

/**
 * The only shape a sender sees. The provider key and the HTTP shape stay
 * behind this interface, so another provider needs no change to `sendMail`.
 */
export type MailProvider = {
  readonly name: string;
  send(message: CleanMail): Promise<ProviderResult>;
};
