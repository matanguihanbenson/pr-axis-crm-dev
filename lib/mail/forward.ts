import type { MailRow } from "@/lib/db/mail";
import type { OutboundDraft } from "./outbound";

export type ForwardFailure = "not_forwarded";

export type ForwardInput = {
  row: Pick<MailRow, "state" | "subject" | "body_text" | "sender">;
  from: { address: string; name?: string | null };
  to: string[];
  cc?: string[];
  bcc?: string[];
  date?: Date;
};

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
    },
  };
}
