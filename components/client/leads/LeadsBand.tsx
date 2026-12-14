import Link from "next/link";
import { Clock, UsersRound } from "lucide-react";
import { ComparisonBars } from "@/components/shared/ComparisonBars";
import { Card, CardBody, Stat } from "@/components/ui/Card";
import { LEADS_EMPTY, sourceBucket, type LeadsBand as Band } from "@/lib/db/leads-content";

export function LeadsBand({ band }: { band: Band }) {
  const days = band.oldestWaitDays;
  return (
    <Card className="mb-4 @container">
      <CardBody className="grid items-center gap-4 @3xl:grid-cols-2">
        <dl className="grid grid-cols-2 gap-3">
          <Stat label="New in 7 days" value={band.weekTotal} icon={<UsersRound className="size-4" aria-hidden />} />
          <Stat
            label="Awaiting a reply"
            icon={<Clock className="size-4" aria-hidden />}
            value={
              <Link href="/leads?tab=waiting" className="text-accent hover:underline">
                {band.waiting}
                {days !== null && <small className="ml-2 text-xs font-normal text-muted">Oldest · {days === 0 ? "Today" : `${days} ${days === 1 ? "day" : "days"} ago`}</small>}
              </Link>
            }
          />
        </dl>
        <section className="border-t border-hairline pt-3 @3xl:border-t-0 @3xl:border-l @3xl:pt-0 @3xl:pl-4">
          <h2 className="mb-2 text-xs font-semibold text-ink">Sources · Last 7 days</h2>
          {band.buckets.length ? (
            <ComparisonBars
              label="New leads by source"
              rows={band.buckets.map((bucket) => ({ ...bucket, label: sourceBucket(bucket.key).label }))}
            />
          ) : <p className="text-xs text-muted">{LEADS_EMPTY.band}</p>}
        </section>
      </CardBody>
    </Card>
  );
}
