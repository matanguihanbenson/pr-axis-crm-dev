import type { MailRow } from "@/lib/db/mail";
import { checkAddress } from "./address";
import type { OutboundDraft } from "./outbound";

export const FORWARD_ADDRESS_REFUSAL = "Add this address before you forward to it.";

export type ForwardFailure = "not_forwarded" | "address_not_allowed";

export type ForwardInput = {
  row: Pick<MailRow, "state" | "subject" | "body_text" | "sender">;
  from: { address: string; name?: string | null };
  to: string[];
  /** The addresses this business has saved for forwarding. */
  allowed?: readonly string[];
  cc?: string[];
  bcc?: string[];
  date?: Date;
};

function allowedAddresses(allowed: readonly string[] | undefined): Set<string> {
  const values = new Set<string>();
  for (const candidate of allowed ?? []) {
    const checked = checkAddress(candidate.trim());
    if (checked.ok) values.add(checked.value.toLowerCase());
  }
  return values;
}

/**
 * The forward plan. It exists before a sender does. A message is planned only
 * from a row that already passed every inbound check; `sendMail` builds the
 * bytes and is the only way out.
 */
export function planForward(
  input: ForwardInput,
): { ok: true; draft: OutboundDraft } | { ok: false; reason: ForwardFailure } {
  // A row that passed every check is planned, and one whose send failed is
  // planned again: the retry must be able to build the same bytes. A held row
  // passed the same checks and only waited for its turn, so Try again plans it
  // with the same bytes.
  if (
    input.row.state !== "forwarded" &&
    input.row.state !== "forward_failed" &&
    input.row.state !== "held"
  ) {
    return { ok: false, reason: "not_forwarded" };
  }

  if (input.to.length === 0) return { ok: false, reason: "address_not_allowed" };
  const allowed = allowedAddresses(input.allowed);
  for (const candidate of input.to) {
    const checked = checkAddress(candidate);
    if (!checked.ok || !allowed.has(checked.value.toLowerCase())) {
      return { ok: false, reason: "address_not_allowed" };
    }
  }

  return {
    ok: true,
    draft: {
      from: input.from,
      to: input.to,
      ...(input.cc === undefined ? {} : { cc: input.cc }),
      ...(input.bcc === undefined ? {} : { bcc: input.bcc }),
      subject: `Fwd: ${input.row.subject}`,
      text: `Forwarded from ${input.row.sender}\n\n${input.row.body_text}`,
      ...(input.date === undefined ? {} : { date: input.date }),
      autoSubmitted: true,
    },
  };
}
