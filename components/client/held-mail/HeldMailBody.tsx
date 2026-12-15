import { FactList } from "@/components/shared/FactList";
import type { HeldMailBody as HeldMailBodyData } from "@/lib/db/held-mail";
import { HELD_COPY } from "@/lib/mail/held";

/**
 * The stored message shown as plain text. Every stored field is a React text
 * child, so markup in a subject, address or body is shown as words and never
 * parsed as HTML, and no link is built from the text.
 */
export function HeldMailBody({
  mail,
  dateText,
}: {
  mail: HeldMailBodyData;
  dateText: string;
}) {
  return (
    <div className="min-w-0 space-y-4 wrap-anywhere">
      <FactList
        rows={[
          ["Subject", mail.subject || "No subject"],
          ["For", mail.recipient],
          ["From", mail.sender],
          ["Kind", mail.kindLabel],
          ["Held", dateText],
          ["Why", mail.reasonText],
        ]}
      />
      <div>
        <h3 className="text-xs font-medium text-muted">Message</h3>
        <div className="mt-1 max-h-[50vh] overflow-auto rounded-control border border-hairline bg-raised/40 p-3">
          <p className="whitespace-pre-wrap break-words text-sm text-ink">{mail.bodyText}</p>
        </div>
        <p className="mt-2 text-xs text-muted">
          This is the message as it arrived. It is shown as text only.
        </p>
      </div>
      {mail.status === "sending" ? (
        <p className="text-xs text-muted">{HELD_COPY.sendingHint}</p>
      ) : mail.status !== "waiting" ? (
        <p className="text-xs text-muted">
          {mail.status === "sent" ? "This message was sent." : "This message was marked as closed."}
        </p>
      ) : null}
    </div>
  );
}
