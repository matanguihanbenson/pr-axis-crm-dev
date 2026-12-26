import Link from "next/link";
import { Card, CardBody } from "@/components/ui/Card";
import {
  CONTACTS_STRIP,
  contactCompanyWords,
  contactStripHref,
  contactStripOwedValues,
  type ContactStripFilter,
  type ContactsStripSummary,
} from "@/lib/contacts-list";

export function ContactsListSummary({
  summary,
  currency = null,
  activeFilter = null,
}: {
  summary: ContactsStripSummary;
  currency?: string | null;
  activeFilter?: ContactStripFilter | null;
}) {
  const tiles: Record<ContactStripFilter, { values: string[]; detail: string | null }> = {
    contacts: {
      values: [summary.contactCount.toLocaleString("en-US")],
      detail: contactCompanyWords(summary.companyCount),
    },
    new: {
      values: [summary.newCount.toLocaleString("en-US")],
      detail: summary.changeLine,
    },
    owed: {
      values: contactStripOwedValues(summary.owed, currency),
      detail: null,
    },
    quiet: {
      values: [summary.quietCount.toLocaleString("en-US")],
      detail: null,
    },
    "no-tags": {
      values: [summary.noTagCount.toLocaleString("en-US")],
      detail: null,
    },
  };
  return (
    <Card>
      <CardBody>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {CONTACTS_STRIP.map((item) => {
            const active = activeFilter === item.key;
            const tile = tiles[item.key];
            return (
              <Link
                key={item.key}
                href={contactStripHref({ filter: item.key, active })}
                scroll={false}
                aria-current={active ? "true" : undefined}
                className={`flex min-h-11 min-w-0 flex-col justify-center gap-1 rounded-control border px-3 py-2 text-left no-underline transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                  active
                    ? "border-accent bg-accent/10 text-ink"
                    : "border-hairline bg-raised text-ink hover:bg-surface"
                }`}
              >
                <span className="text-xs font-medium wrap-anywhere text-muted">{item.label}</span>
                <span className="text-lg font-semibold tabular-nums wrap-anywhere text-ink">
                  {tile.values.map((value) => (
                    <span key={value} className="block">
                      {value}
                    </span>
                  ))}
                </span>
                {tile.detail ? (
                  <span className="text-xs tabular-nums wrap-anywhere text-muted">{tile.detail}</span>
                ) : null}
              </Link>
            );
          })}
        </div>
      </CardBody>
    </Card>
  );
}
