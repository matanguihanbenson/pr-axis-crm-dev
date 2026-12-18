import Link from "next/link";
import { CheckCircle2, Clock, MessageSquareText, UsersRound } from "lucide-react";
import { Card, CardBody, Stat } from "@/components/ui/Card";
import {
  LEADS_EMPTY,
  sourceBucket,
  topLeadSources,
  type LeadsBand as Band,
} from "@/lib/db/leads-content";

export function LeadsBand({ band }: { band: Band }) {
  const days = band.oldestWaitDays;
  const topSources = topLeadSources(band.buckets, 3);
  return (
    <section aria-label="Leads summary" className="mb-4 grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Card className="min-w-0">
        <CardBody>
          <dl>
            <Stat
              label="Leads · Last 7 days"
              value={band.weekTotal.toLocaleString("en-US")}
              icon={<UsersRound className="size-4" aria-hidden />}
            />
          </dl>
        </CardBody>
      </Card>
      <Card className="min-w-0">
        <CardBody>
          <h2 className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted">
            <MessageSquareText className="size-4" aria-hidden />
            Top sources · Last 7 days
          </h2>
          {topSources.length ? (
            <ul className="space-y-1">
              {topSources.map((source) => (
                <li key={source.key} className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="min-w-0 wrap-anywhere text-ink">{sourceBucket(source.key).label}</span>
                  <span className="shrink-0 tabular-nums font-semibold text-ink">{source.count}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">{LEADS_EMPTY.band}</p>
          )}
        </CardBody>
      </Card>
      <Card className="min-w-0">
        <CardBody>
          <dl>
            <Stat
              label="Not yet followed up"
              icon={<Clock className="size-4" aria-hidden />}
              value={
                <Link
                  href="/leads?tab=waiting"
                  className="touch-target inline-flex min-h-11 items-center text-accent hover:underline"
                >
                  {band.waiting}
                  {band.waiting > 0 && days !== null ? (
                    <small className="ml-2 text-xs font-normal text-muted">
                      Oldest · {days === 0 ? "Today" : `${days} ${days === 1 ? "day" : "days"} ago`}
                    </small>
                  ) : null}
                </Link>
              }
            />
          </dl>
        </CardBody>
      </Card>
      <Card className="min-w-0">
        <CardBody>
          <dl>
            <Stat
              label="Converted · Last 7 days"
              value={band.converted.toLocaleString("en-US")}
              icon={<CheckCircle2 className="size-4" aria-hidden />}
            />
          </dl>
        </CardBody>
      </Card>
    </section>
  );
}
