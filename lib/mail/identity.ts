import {
  addSignatureToHtml,
  addSignatureToText,
  senderNameOrDefault,
} from "@/lib/email-identity";
import type { OutboundDraft } from "./outbound";

export type TenantEmailIdentity = {
  business_name: string;
  email_sender_name: string | null;
  email_signature: string | null;
};

/**
 * The sender name and the signature on one draft. The from address is never
 * touched, because the sending domain only allows its own address.
 */
export function applyEmailIdentity(
  draft: OutboundDraft,
  identity: TenantEmailIdentity | null,
  options: { signature: boolean },
): OutboundDraft {
  if (!identity) return draft;
  const name = senderNameOrDefault(identity.email_sender_name, identity.business_name);
  const next: OutboundDraft = {
    ...draft,
    from: { ...draft.from, ...(name ? { name } : {}) },
  };
  if (!options.signature) return next;
  const text = addSignatureToText(draft.text, identity.email_signature);
  if (text === draft.text) return next;
  return {
    ...next,
    text,
    ...(draft.html ? { html: addSignatureToHtml(draft.html, identity.email_signature) } : {}),
  };
}
