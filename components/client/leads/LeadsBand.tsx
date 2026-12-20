import Link from "next/link";
import { CheckCircle2, Clock, UsersRound } from "lucide-react";
import { Card, CardBody, Stat } from "@/components/ui/Card";
import type { LeadsBand as Band } from "@/lib/db/leads-content";

export function LeadsBand({ band }: { band: Band }) {
  const days = band.oldestWaitDays;
  return (
    <section aria-label="Leads summary" className="mb-4 grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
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
