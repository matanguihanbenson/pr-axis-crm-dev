import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import {
  nextVisitSentence,
  servedByWords,
  visitPriceWords,
  visitStatusWords,
  visitsSentence,
  type VisitsPage,
} from "@/lib/db/contact-visits";
import { DEFAULT_WORK_WORD, WORK_WORD_EMPTY, workWords } from "@/lib/visit-words";

const TONE: Record<string, "neutral" | "ok" | "warn" | "danger"> = {
  booked: "neutral",
  confirmed: "ok",
  completed: "ok",
  no_show: "danger",
  cancelled: "warn",
};

/** Every piece of work this person has, newest first, and what they came to. */
export function ContactVisits({ data, workWord = DEFAULT_WORK_WORD }: { data: VisitsPage; workWord?: unknown }) {
  const words = workWords(workWord);
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title={words.many} />
        <CardBody className="space-y-1 border-t border-hairline">
          {data.visits.length === 0 ? (
            <p className="text-sm text-muted">{WORK_WORD_EMPTY.none(workWord)}</p>
          ) : (
            <>
              <p className="text-sm font-medium text-ink">
                {visitsSentence(data.count, data.totalCents, data.currency, workWord)}
              </p>
              {data.next ? (
                <p className="text-sm text-muted">{nextVisitSentence(data.next, workWord)}</p>
              ) : null}
            </>
          )}
        </CardBody>
      </Card>

      {data.visits.length === 0 ? null : (
        <Card>
          <CardHeader title={`Every ${words.lowerOne}`} />
          <CardBody flush className="border-t border-hairline">
            <ul className="divide-y divide-hairline">
              {data.visits.map((visit) => {
                const price = visitPriceWords(visit.priceCents, data.currency);
                return (
                  <li key={visit.id} className="px-5 py-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                      <Link
                        href={`/booking/details/${visit.id}`}
                        className="min-h-11 text-sm font-medium text-ink hover:text-accent"
                      >
                        {visit.day}, {visit.time}
                      </Link>
                      <Badge tone={TONE[visit.status]}>{visitStatusWords(visit.status)}</Badge>
                    </div>
                    <p className="text-sm text-ink">
                      {visit.serviceName ?? visit.title}
                      {price ? <span className="text-muted"> · {price}</span> : null}
                    </p>
                    {visit.staffName ? (
                      <p className="text-xs text-muted">{servedByWords(visit.staffName)}</p>
                    ) : null}
                    {visit.cancelled ? (
                      <p className="text-xs text-muted">{WORK_WORD_EMPTY.cancelled(workWord)}</p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
