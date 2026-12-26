import Link from "next/link";
export type StripFact = { key: string; words: string; href: string };

/** The short facts above the Invoices list. A fact with nothing in it is left out. */
export function InvoiceFactsStrip({ facts, otherLine }: { facts: StripFact[]; otherLine: string | null }) {
  if (facts.length === 0 && !otherLine) return null;
  return (
    <div className="space-y-1">
      <nav aria-label="Invoice facts" className="flex flex-wrap gap-2">
        {facts.map((fact) => (
          <Link
            key={fact.key}
            href={fact.href}
            className="inline-flex min-h-11 items-center rounded-[4px] border border-hairline bg-raised px-3 text-sm font-medium tabular-nums text-ink no-underline hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {fact.words}
          </Link>
        ))}
      </nav>
      {otherLine ? <p className="text-xs text-muted">{otherLine}</p> : null}
    </div>
  );
}
