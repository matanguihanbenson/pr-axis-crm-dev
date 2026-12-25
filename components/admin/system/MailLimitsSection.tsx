import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { readMailLimitView } from "@/lib/mail/limit-view";
import { MailLimitRow } from "./MailLimitRow";

const INFO_BODY =
  "The mail gate reads these values before every email. It counts sends from the start of the minute and the start of the day in UTC, and refuses the send when one count has reached its limit. One missing value stops email for every business.";

const LOWER_NOTE =
  "Lowering a value below what businesses already sent today does not undo those sends. The gate refuses the next send until the count drops under the new value. The minute count clears when the next minute starts, and the daily counts clear at midnight UTC.";

export async function MailLimitsSection() {
  const rows = await readMailLimitView();

  return (
    <Card>
      <CardHeader
        title="Mail send limits"
        description="The values the mail gate reads before every send. A change applies to the next send, with no deploy."
        info={
          <InfoPopover title="Mail send limits" label="Mail send limits" body={INFO_BODY} align="end" />
        }
      />
      <CardBody flush className="border-t border-hairline">
        <ul className="divide-y divide-hairline">
          {rows.map((row) => (
            <MailLimitRow key={row.key} row={row} value={row.value} />
          ))}
        </ul>
        <p className="border-t border-hairline px-4 py-3 text-xs leading-4 text-muted">{LOWER_NOTE}</p>
      </CardBody>
    </Card>
  );
}
