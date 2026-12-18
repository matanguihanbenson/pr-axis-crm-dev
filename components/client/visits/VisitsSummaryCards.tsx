import { Card, CardBody, Stat } from "@/components/ui/Card";
import { moneyWords } from "@/lib/db/contact-visits";
import type { VisitsSummary } from "@/lib/db/visits";
import { DEFAULT_WORK_WORD, workWords } from "@/lib/visit-words";

/** At-a-glance counts for the chosen range and filters, apart from status. */
export function VisitsSummaryCards({
  summary,
  currency,
  workWord = DEFAULT_WORK_WORD,
}: {
  summary: VisitsSummary;
  currency: string | null;
  workWord?: unknown;
}) {
  const word = workWords(workWord);
  const cards = [
    { label: `${word.many} completed`, value: summary.completed.toLocaleString("en-US") },
    { label: `${word.many} coming up`, value: summary.upcoming.toLocaleString("en-US") },
    { label: "Cancelled", value: summary.cancelled.toLocaleString("en-US") },
    { label: `${word.one} value`, value: moneyWords(summary.valueCents, currency) },
  ];

  return (
    <section aria-label={`${word.many} summary`} className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map((card) => (
        <Card key={card.label} className="min-w-0">
          <CardBody>
            <dl>
              <Stat label={card.label} value={card.value} />
            </dl>
          </CardBody>
        </Card>
      ))}
    </section>
  );
}
