import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { LEADS_EMPTY, bandSentence, waitSentence, type LeadsBand as Band } from "@/lib/db/leads-content";

/** The week in words before the list: where the leads came from, who waits. */
export function LeadsBand({ band }: { band: Band }) {
  const week = band.weekTotal === 0 ? LEADS_EMPTY.band : bandSentence(band);
  return (
    <Card className="mb-4">
      <CardHeader title="This week" />
      <CardBody className="space-y-1 border-t border-hairline">
        <p className="text-sm text-ink">{week}</p>
        <p className="text-sm text-muted">{waitSentence(band)}</p>
      </CardBody>
    </Card>
  );
}
