import Link from "next/link";
import { ReceiptText } from "lucide-react";
import { EmptyState } from "@/components/shared/EmptyState";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import {
  CONTACT_ACTIVITY_COPY,
  contactActivityHref,
  type ContactActivityData,
} from "@/lib/contact-activity";
import { invoiceMoneyWords } from "@/lib/invoice-words";
import { formatDate } from "@/lib/utils/format";

export function ContactRecentActivityCard({
  data,
  contactId,
  currency = null,
}: {
  data: ContactActivityData;
  contactId: string;
  currency?: string | null;
}) {
  const allHref = contactActivityHref(contactId);

  return (
    <section
      id="contact-recent-activity"
      aria-labelledby="contact-recent-activity-heading"
      className="mt-4 min-w-0"
    >
      <Card>
        <CardHeader
          title={
            <span id="contact-recent-activity-heading">{CONTACT_ACTIVITY_COPY.title}</span>
          }
          icon={<ReceiptText className="size-4" aria-hidden />}
          description={CONTACT_ACTIVITY_COPY.description}
          action={
            data.rows.length > 0 ? (
              <Link
                href={allHref}
                className="touch-target inline-flex min-h-11 items-center text-xs font-medium text-accent hover:underline focus-visible:underline"
              >
                {CONTACT_ACTIVITY_COPY.seeAll}
              </Link>
            ) : null
          }
        />
        <CardBody flush className="border-t border-hairline">
          {data.rows.length === 0 ? (
            <div className="p-4">
              <EmptyState compact icon={ReceiptText} title={CONTACT_ACTIVITY_COPY.empty} />
            </div>
          ) : (
            <ul
              aria-label={`${CONTACT_ACTIVITY_COPY.title}, newest first`}
              className="divide-y divide-hairline"
            >
              {data.rows.map((row) => (
                <li key={row.key}>
                  <Link
                    href={row.href ?? allHref}
                    className="flex min-h-11 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 px-4 py-2 text-sm hover:text-accent"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-ink wrap-anywhere">
                        {row.line}
                      </span>
                      <span className="mt-0.5 block text-xs tabular-nums text-muted">
                        <time dateTime={row.date}>{formatDate(row.date, "UTC")}</time>
                      </span>
                    </span>
                    <span className="shrink-0 font-medium tabular-nums text-ink">
                      {invoiceMoneyWords(row.amountCents, row.currency ?? currency)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </section>
  );
}
