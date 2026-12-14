import { Card, CardBody } from "@/components/ui/Card";
import { LEADS_EMPTY, bandSentence, waitSentence, type LeadsBand as Band } from "@/lib/db/leads-content";

/** The week in words before the list: where the leads came from, who waits. */
export function LeadsBand({ band }: { band: Band }) {
  const week = band.weekTotal === 0 ? LEADS_EMPTY.band : bandSentence(band);
  return (
    <Card className="mb-3 @container">
      <CardBody className="flex flex-col gap-x-4 gap-y-1 @2xl:flex-row @2xl:justify-between">
        <p className="text-sm text-ink">{week}</p>
        <p className="text-sm font-medium text-ink @2xl:max-w-sm @2xl:border-l @2xl:border-hairline @2xl:pl-4">{waitSentence(band)}</p>
      </CardBody>
    </Card>
  );
}
