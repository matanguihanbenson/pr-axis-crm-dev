import { Card, CardBody } from "@/components/ui/Card";
import { LEADS_EMPTY, type LeadSourceCount } from "@/lib/db/leads-content";

/** Where the leads come from: one line per source, the biggest count first. */
export function LeadSourceStrip({ sources }: { sources: LeadSourceCount[] }) {
  return (
    <section aria-label="Where the leads come from" className="mb-4">
      <Card>
        <CardBody>
          <h2 className="mb-2 text-xs font-medium text-muted">Where the leads come from</h2>
          {sources.length === 0 ? (
            <p className="text-sm text-muted">{LEADS_EMPTY.sources}</p>
          ) : (
            <ul className="space-y-1">
              {sources.map((source) => (
                <li
                  key={source.key}
                  className="flex flex-wrap items-baseline justify-between gap-x-2 text-sm"
                >
                  <span className="min-w-0 wrap-anywhere text-ink">{source.label}</span>
                  <span className="shrink-0 tabular-nums text-ink">
                    <span className="sr-only">, </span>
                    {source.count}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </section>
  );
}
