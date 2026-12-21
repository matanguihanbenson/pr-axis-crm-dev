import Link from "next/link";
import { ArrowRight, History } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/shared/EmptyState";
import {
  CONTACT_STORY_EMPTY,
  groupContactStory,
  type ContactStoryEntry,
} from "@/lib/contact-story";
import { invoiceMoneyWords } from "@/lib/invoice-words";
import { formatDateTime } from "@/lib/utils/format";

function StoryRow({
  entry,
  timeZone,
}: {
  entry: ContactStoryEntry;
  timeZone: string;
}) {
  const amount =
    entry.amountCents == null ? null : invoiceMoneyWords(entry.amountCents, entry.currency);
  const body = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block text-sm text-ink wrap-anywhere">{entry.line}</span>
        <time
          dateTime={entry.at}
          className="mt-0.5 block text-xs tabular-nums text-muted"
        >
          {formatDateTime(entry.at, timeZone)}
        </time>
      </span>
      {amount ? (
        <span className="shrink-0 text-sm tabular-nums text-ink">{amount}</span>
      ) : null}
      {entry.href ? (
        <ArrowRight aria-hidden className="mt-1 size-3.5 shrink-0 text-muted" />
      ) : null}
    </>
  );

  if (!entry.href) {
    return <span className="flex min-h-11 items-start gap-3 px-4 py-2.5">{body}</span>;
  }
  return (
    <Link
      href={entry.href}
      className="flex min-h-11 items-start gap-3 px-4 py-2.5 hover:bg-surface-subtle"
    >
      {body}
    </Link>
  );
}

export function ContactStory({
  entries,
  hasMore,
  page,
  timeZone,
  today,
  baseHref,
}: {
  entries: ContactStoryEntry[];
  hasMore: boolean;
  page: number;
  timeZone: string;
  today: string;
  baseHref: string;
}) {
  const groups = groupContactStory(entries, timeZone, today);
  const nextHref = `${baseHref}?tl=${page + 1}#timeline`;

  return (
    <section id="timeline" className="min-w-0">
      <Card>
        <CardHeader
          title="Timeline"
          icon={<History className="size-4" aria-hidden />}
          description="What happened with this person, newest first."
        />
        <CardBody className="border-t border-hairline p-0">
          {entries.length === 0 ? (
            <div className="p-4">
              <EmptyState compact icon={History} title={CONTACT_STORY_EMPTY} />
            </div>
          ) : (
            <>
              <div className="divide-y divide-hairline">
                {groups.map((group) => (
                  <section key={group.day} aria-label={group.label}>
                    <h3 className="bg-surface-subtle px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
                      {group.label}
                    </h3>
                    <ul className="divide-y divide-hairline">
                      {group.entries.map((entry) => (
                        <li key={entry.key}>
                          <StoryRow entry={entry} timeZone={timeZone} />
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
              {hasMore ? (
                <div className="border-t border-hairline px-4 py-2">
                  <Link
                    href={nextHref}
                    className="inline-flex min-h-11 items-center text-sm font-medium text-accent hover:underline"
                  >
                    Show older
                  </Link>
                </div>
              ) : null}
            </>
          )}
        </CardBody>
      </Card>
    </section>
  );
}
