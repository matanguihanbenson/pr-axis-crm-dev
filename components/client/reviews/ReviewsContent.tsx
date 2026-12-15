import Link from "next/link";
import { ArrowRight, Clock, Mail, MessageCircle, Star, UsersRound } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader, Stat } from "@/components/ui/Card";
import { ViewSwitcher } from "@/components/shared/ViewSwitcher";
import { EmptyState } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/Button";
import { CopyButton } from "@/components/shared/CopyButton";
import { AskAllButton, AskForReviewButton } from "./AskForReview";
import {
  REVIEW_EMPTY,
  REVIEW_TABS,
  tabLabel,
  tabEmpty,
  type ReviewRequest,
  type ReviewsContent,
  type UnaskedPerson,
} from "@/lib/db/reviews";
import { REVIEW_RECEIVED_EMPTY } from "@/lib/review-words";
import { formatDate } from "@/lib/utils/format";

function Rows({ rows, timeZone }: { rows: ReviewRequest[]; timeZone: string }) {
  return (
    <ul className="divide-y divide-hairline">
      {rows.map((row) => (
        <li key={row.id}>
          <Link
            href={row.href}
            className="flex min-h-11 flex-col items-start gap-x-3 gap-y-1 py-2.5 text-sm hover:text-accent focus-visible:underline sm:flex-row sm:items-center sm:justify-between"
          >
            <span className="min-w-0">
              <span className="block break-words font-medium text-ink">{row.name}</span>
              <span className="block text-xs tabular-nums text-muted">
                {row.company ? `${row.company} · ` : ""}Asked{" "}
                {formatDate(row.askedAt, timeZone)} · {row.askedWords}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-2">
              <Badge tone={row.answered ? "ok" : "neutral"}>
                {row.answered ? "Left a review" : "No review yet"}
              </Badge>
              <ArrowRight aria-hidden className="size-3.5" />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function ReviewsContent({
  view,
  data,
  timeZone,
  reviewLink,
  canWrite,
  unasked,
  canAsk,
}: {
  view: "received" | "requests" | "ask";
  data: ReviewsContent;
  timeZone: string;
  reviewLink: string | null;
  canWrite: boolean;
  unasked: UnaskedPerson[];
  canAsk: boolean;
}) {
  const { counts } = data;
  const eligible = unasked.filter((person) => person.email);
  const requests = data.tab === "waiting" ? data.followUp : data.rows;

  return (
    <article className="space-y-4 wrap-anywhere">
      <Card>
        <dl className="grid grid-cols-2 gap-3 px-4 py-3 lg:grid-cols-4">
          <Stat label="People asked" value={counts.asked} icon={<Mail aria-hidden className="size-4" />} />
          <Stat label="Asked this month" value={counts.askedThisMonth} icon={<UsersRound aria-hidden className="size-4" />} />
          <Stat label="Left a review" value={counts.answered} icon={<MessageCircle aria-hidden className="size-4" />} />
          <Stat label="Waiting" value={counts.waiting} icon={<Clock aria-hidden className="size-4" />} />
        </dl>
      </Card>
      {view === "received" ? (
        <Card>
          <CardHeader
            title="Customer feedback"
            icon={<Star aria-hidden className="size-4" />}
            description={data.received.length ? "Newest ratings first" : undefined}
          />
          <CardBody className="border-t border-hairline">
            {!data.received.length ? (
              <EmptyState icon={Star} title="No ratings yet" description={REVIEW_RECEIVED_EMPTY}
                action={<Button size="sm" href="/reviews?view=ask">Ask for reviews</Button>} />
            ) : (
              <ul className="divide-y divide-hairline">
                {data.received.map((review) => (
                  <li key={review.id} className="grid items-start gap-2 py-3 first:pt-0 last:pb-0 md:grid-cols-3">
                    <header>
                      <h3 className="text-sm font-medium text-ink">{review.reviewerName || "Customer"}</h3>
                      <p className="mt-1 flex gap-0.5" role="img" aria-label={review.ratingWords}>
                        {[1, 2, 3, 4, 5].map((n) => (
                          <Star key={n} aria-hidden className={`size-3.5 ${review.rating >= n ? "fill-current text-accent" : "text-muted"}`} />
                        ))}
                      </p>
                      <time className="text-xs text-muted" dateTime={review.arrivedAt}>{formatDate(review.arrivedAt, timeZone)}</time>
                    </header>
                    <blockquote className="max-w-prose text-sm whitespace-pre-line text-ink md:col-span-2">
                      {review.bodyWords.length > 200 || review.bodyWords.split("\n").length > 3 ? (
                        <details className="group">
                          <summary className="cursor-pointer text-xs text-accent">
                            <span className="group-open:hidden">Read full review</span>
                            <span className="hidden group-open:inline">Show less</span>
                            <span className="mt-1 line-clamp-2 text-sm text-ink group-open:hidden">{review.bodyWords.slice(0, 200)}</span>
                          </summary>
                          {review.bodyWords}
                        </details>
                      ) : review.bodyWords}
                    </blockquote>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      ) : view === "requests" ? (
        <Card>
          <CardHeader
            title="Review requests"
            description={data.tab === "waiting" ? "Longest wait first" : "Newest request first"}
            action={<ViewSwitcher label="Request status" items={REVIEW_TABS.map(({ value }) => ({
              value,
              label: tabLabel(value, counts[value === "all" ? "asked" : value]),
              href: `/reviews?tab=${value}`,
              isActive: value === data.tab,
            }))} />}
          />
          <CardBody className="border-t border-hairline">
            {requests.length ? (
              <Rows rows={requests} timeZone={timeZone} />
            ) : (
              <EmptyState
                compact
                icon={Star}
                title={tabEmpty(data.tab)}
                action={
                  canAsk && data.tab !== "waiting" ? (
                    <Button size="sm" variant="secondary" href="/reviews?view=ask">
                      Ask for reviews
                    </Button>
                  ) : undefined
                }
              />
            )}
          </CardBody>
        </Card>
      ) : (
        <Card>
          <CardHeader
            title="Served, never asked"
            description="Their job is done and no review request has gone out yet."
            action={
              canAsk && eligible.length > 1 ? (
                <AskAllButton contactIds={eligible.map((person) => person.id)} />
              ) : null
            }
          />
          <CardBody className="border-t border-hairline">
            {unasked.length === 0 ? (
              <EmptyState compact icon={UsersRound} title={REVIEW_EMPTY.unasked} />
            ) : (
              <ul className="divide-y divide-hairline">
                {unasked.map((person) => (
                  <li
                    key={person.id}
                    className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2.5"
                  >
                    <span className="min-w-0">
                      <Link
                        href={person.href}
                        className="block text-sm font-medium text-ink underline-offset-2 hover:underline"
                      >
                        {person.name}
                      </Link>
                      <span className="block text-xs tabular-nums text-muted">
                        {person.jobDoneAt
                          ? `Job done ${formatDate(person.jobDoneAt, timeZone)} · ${person.jobDoneWords}`
                          : "No job date is recorded."}
                      </span>
                    </span>
                    {canAsk && person.email ? (
                      <AskForReviewButton contactId={person.id} name={person.name} />
                    ) : (
                      <span className="text-xs text-muted">
                        {person.email ? "You cannot ask from this account." : "No email address on file."}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      )}
      {reviewLink && (
        <details className="rounded-card border border-hairline bg-surface px-4 text-sm text-ink">
          <summary className="cursor-pointer py-3 font-medium">Google review link</summary>
          <footer className="flex flex-wrap items-center gap-3 pb-3">
            <a href={reviewLink} target="_blank" rel="noreferrer" className="break-all text-accent hover:underline">{reviewLink}</a>
            <CopyButton value={reviewLink} />
          </footer>
        </details>
      )}
      {!canWrite && view === "ask" && <p className="text-xs text-muted">Ask the business owner to change the review link or message wording.</p>}
    </article>
  );
}
