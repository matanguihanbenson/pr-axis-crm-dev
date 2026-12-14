import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { CopyButton } from "@/components/shared/CopyButton";
import { AskAllButton, AskForReviewButton } from "./AskForReview";
import {
  REVIEW_EMPTY,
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

/**
 * The reviews page body. The app stores the request date and whether a review
 * came back, so every block below speaks only to those two facts.
 */
export function ReviewsContent({
  data,
  timeZone,
  reviewLink,
  canWrite,
  unasked,
  canAsk,
}: {
  data: ReviewsContent;
  timeZone: string;
  reviewLink: string | null;
  canWrite: boolean;
  unasked: UnaskedPerson[];
  canAsk: boolean;
}) {
  const { counts } = data;
  const tabCount =
    data.tab === "answered" ? counts.answered : data.tab === "waiting" ? counts.waiting : counts.asked;
  const hiddenRows = tabCount - data.rows.length;

  return (
    <div className="space-y-4 wrap-anywhere">
      <Card>
        <CardHeader
          title="Served, never asked"
          description="Their job is done and no review request has gone out yet."
          action={
            canAsk && unasked.length > 1 ? (
              <AskAllButton contactIds={unasked.map((person) => person.id)} />
            ) : null
          }
        />
        <CardBody className="border-t border-hairline">
          {unasked.length === 0 ? (
            <p className="text-sm text-muted">{REVIEW_EMPTY.unasked}</p>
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

      <section className="grid min-w-0 items-start gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader
            title="Review requests"
            description="Newest request first. Open a person to send them a message."
          />
          <CardBody className="border-t border-hairline">
            <p className="text-sm font-medium text-ink">{data.summary}</p>

            <section className="mt-3 border-t border-hairline pt-2">
              {data.rows.length === 0 ? (
                <p className="text-sm text-muted">{tabEmpty(data.tab)}</p>
              ) : (
                <>
                  <Rows rows={data.rows} timeZone={timeZone} />
                  {hiddenRows > 0 ? (
                    <p className="mt-3 text-xs text-muted">
                      Showing the newest {data.rows.length} of {tabCount}.
                    </p>
                  ) : null}
                </>
              )}
            </section>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Asked, no answer"
            description="The longest wait first. These people were asked for a review and none has come back."
          />
          <CardBody className="border-t border-hairline">
            {data.followUp.length === 0 ? (
              <p className="text-sm text-muted">{REVIEW_EMPTY.followUp}</p>
            ) : (
              <Rows rows={data.followUp} timeZone={timeZone} />
            )}
          </CardBody>
        </Card>
      </section>

      <Card>
        <CardHeader
          title="What came back"
          description="Newest first. The stars, the name to show and the words the customer wrote."
        />
        <CardBody className="border-t border-hairline">
          {data.received.length === 0 ? (
            <p className="text-sm text-muted">{REVIEW_RECEIVED_EMPTY}</p>
          ) : (
            <ul className="divide-y divide-hairline">
              {data.received.map((review) => (
                <li key={review.id} className="space-y-1 py-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                    <p className="text-sm font-medium text-ink">
                      {review.ratingWords}
                      {review.reviewerName ? (
                        <span className="font-normal text-muted"> · {review.reviewerName}</span>
                      ) : null}
                    </p>
                    <p className="text-xs tabular-nums text-muted">
                      Arrived {formatDate(review.arrivedAt, timeZone)}
                    </p>
                  </div>
                  <blockquote className="border-l-2 border-hairline pl-3 text-sm text-ink">
                    {review.bodyWords}
                  </blockquote>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Your Google review link"
          description="This is the link customers receive after a finished job."
        />
        <CardBody className="border-t border-hairline">
          {reviewLink ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <a
                href={reviewLink}
                target="_blank"
                rel="noreferrer"
                className="min-h-11 min-w-0 break-all text-sm text-accent hover:underline"
              >
                {reviewLink}
              </a>
              <CopyButton value={reviewLink} />
            </div>
          ) : (
            <p className="text-sm text-muted">
              No review link is set, so no customer gets a review request.
              {canWrite ? null : " Ask the business owner to add it in Settings."}
            </p>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
