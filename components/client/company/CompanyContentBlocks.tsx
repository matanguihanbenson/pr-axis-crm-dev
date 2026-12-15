import Link from "next/link";
import {
  ArrowRight,
  BriefcaseBusiness,
  CalendarDays,
  FileText,
  History,
  MessagesSquare,
  Tags,
  UserRound,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader, Stat } from "@/components/ui/Card";
import { AddPersonDialog } from "@/components/client/AddPersonDialog";
import { EmptyState } from "@/components/shared/EmptyState";
import { FactList } from "@/components/shared/FactList";
import {
  COMPANY_EMPTY,
  companyMoney,
  quoteValueWords,
  type CompanyContent,
} from "@/lib/db/company-content";
import { dateInZone } from "@/lib/booking";
import { quoteTotalWords, validUntilWords } from "@/lib/quotes-words";
import { formatDate, formatRelative } from "@/lib/utils/format";

function Row({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="flex min-h-11 items-center justify-between gap-3 py-2 text-sm hover:text-accent"
    >
      {children}
      <ArrowRight aria-hidden className="size-3.5 shrink-0" />
    </Link>
  );
}

function timeOf(value: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

/**
 * The company page body, top to bottom. Every block reads its rows from one
 * read of the company content and says one plain sentence when it has nothing.
 */
export function CompanyContentBlocks({
  data,
  timeZone,
  enabled,
}: {
  data: CompanyContent;
  timeZone: string;
  enabled: readonly string[];
}) {
  const companyId = data.company.id;
  const peopleHref = `/contacts?company=${companyId}`;
  const dealsHref = "/pipeline";
  const bookingOn = enabled.includes("appointment");
  const messageOn = enabled.includes("instant_reply");

  return (
    <div className="space-y-4">
      <div className="space-y-4">
        <Card>
          <CardHeader
            title="Who is here?"
            description={
              data.peopleTotal === 0
                ? undefined
                : `${data.peopleTotal} ${data.peopleTotal === 1 ? "person" : "people"} at this company`
            }
          />
          <CardBody className="border-t border-hairline">
            {data.people.length === 0 ? (
              <EmptyState
                compact
                icon={UserRound}
                title={COMPANY_EMPTY.people}
                action={
                  <AddPersonDialog
                    defaultCompany={data.company.name}
                    triggerLabel="Add the first person"
                  />
                }
              />
            ) : (
              <ul className="divide-y divide-hairline">
                {data.people.map((person) => (
                  <li key={person.id}>
                    <Row href={person.href}>
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-ink">{person.name}</span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
                          {person.jobTitle ? <span>{person.jobTitle}</span> : null}
                          <span className="break-all">
                            {person.reach ? person.reach.value : "No phone or email"}
                          </span>
                          <span className="tabular-nums">
                            {person.nextVisitAt
                              ? `Next visit ${formatDate(person.nextVisitAt, timeZone)}`
                              : "No visit booked"}
                          </span>
                        </span>
                      </span>
                    </Row>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="What is in play?"
            description={
              data.quotes.length === 0
                ? undefined
                : "Open quotes for this company, newest first."
            }
            action={
              <Link
                href={`/quotes?company=${companyId}`}
                className="text-xs text-accent hover:underline"
              >
                See all quotes
              </Link>
            }
          />
          <CardBody className="border-t border-hairline">
            {data.quotes.length === 0 ? (
              <EmptyState
                compact
                icon={FileText}
                title={COMPANY_EMPTY.quotes}
                action={
                  <Button size="sm" variant="secondary" href="/quotes/new">
                    New quote
                  </Button>
                }
              />
            ) : (
              <ul className="divide-y divide-hairline">
                {data.quotes.map((quote) => (
                  <li key={quote.id}>
                    <Row href={quote.href}>
                      <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                        <span className="min-w-0">
                          <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                            <span className="text-xs tabular-nums text-muted">{quote.number}</span>
                            <span className="font-medium text-ink">{quote.title}</span>
                          </span>
                          <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                            <Badge tone="neutral">{quote.statusWords}</Badge>
                            <span className="tabular-nums">
                              {quote.validUntil ? validUntilWords(quote.validUntil) : "No end date"}
                            </span>
                          </span>
                        </span>
                        <span className="shrink-0 text-sm font-medium tabular-nums text-ink">
                          {quoteTotalWords(quote.totalCents, data.stats.currency)}
                        </span>
                      </span>
                    </Row>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="What has been paid or promised?" />
          <CardBody className="border-t border-hairline">
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Stat
                label="Open quotes"
                value={quoteValueWords(data.stats.openValueCents, data.stats.currency)}
                info={
                  <span className="tabular-nums">
                    · {data.stats.openCount} {data.stats.openCount === 1 ? "quote" : "quotes"}
                  </span>
                }
              />
              <Stat
                label="Accepted this year"
                value={quoteValueWords(data.stats.acceptedValueCents, data.stats.currency)}
                info={
                  <span className="tabular-nums">
                    · {data.stats.acceptedCount}{" "}
                    {data.stats.acceptedCount === 1 ? "quote" : "quotes"}
                  </span>
                }
              />
            </dl>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="What happened lately?" description="The last five events for this company." />
          <CardBody className="border-t border-hairline">
            {data.recentEvents.length === 0 ? (
              <EmptyState compact icon={History} title={COMPANY_EMPTY.activity} />
            ) : (
              <ol className="divide-y divide-hairline">
                {data.recentEvents.map((event) => (
                  <li
                    key={event.id}
                    className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-2 text-sm"
                  >
                    <span className="min-w-0 text-ink">{event.sentence}</span>
                    <time dateTime={event.at} className="shrink-0 text-xs tabular-nums text-muted">
                      {formatDate(event.at, timeZone)}
                    </time>
                  </li>
                ))}
              </ol>
            )}
          </CardBody>
        </Card>
      </div>

      <div className="grid min-w-0 grid-cols-1 items-start gap-4 break-words lg:grid-cols-2">
      <Card>
        <CardHeader title="Business" />
        <CardBody className="border-t border-hairline">
          <FactList
            rows={[
              ["Phone", data.company.phone ?? "None"],
              ["Email", data.company.email ?? "None"],
              ["Website", data.company.website ?? "None"],
              ["Notes", data.company.notes ?? "None"],
            ]}
          />
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="People"
          description={
            data.peopleTotal === 0
              ? undefined
              : `${data.peopleTotal} ${data.peopleTotal === 1 ? "person" : "people"} at this company`
          }
          action={
            data.peopleTotal > data.people.length ? (
              <Link href={peopleHref} className="text-xs text-accent hover:underline">
                View all {data.peopleTotal} people
              </Link>
            ) : null
          }
        />
        <CardBody className="border-t border-hairline">
          {data.people.length === 0 ? (
            <EmptyState
              compact
              icon={Users}
              title={COMPANY_EMPTY.people}
              action={
                <AddPersonDialog
                  defaultCompany={data.company.name}
                  triggerLabel="Add the first person"
                />
              }
            />
          ) : (
            <ul className="divide-y divide-hairline">
              {data.people.map((person) => (
                <li key={person.id}>
                  <Row href={person.href}>
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-ink">{person.name}</span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-1.5">
                        {person.jobTitle ? (
                          <span className="text-xs text-muted">{person.jobTitle}</span>
                        ) : null}
                        {person.marks.map((mark) => (
                          <Badge key={mark} tone="neutral">
                            {mark}
                          </Badge>
                        ))}
                      </span>
                    </span>
                  </Row>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Deals"
          description={data.openLine ?? undefined}
          action={
            data.deals.length ? (
              <Link href={dealsHref} className="text-xs text-accent hover:underline">
                Open the pipeline
              </Link>
            ) : null
          }
        />
        <CardBody className="border-t border-hairline">
          {data.deals.length === 0 ? (
            <EmptyState
              compact
              icon={BriefcaseBusiness}
              title={COMPANY_EMPTY.deals}
              action={
                <Button size="sm" variant="secondary" href="/pipeline">
                  Open pipeline
                </Button>
              }
            />
          ) : (
            <ul className="divide-y divide-hairline">
              {data.deals.map((deal) => (
                <li key={deal.id}>
                  <Row href={deal.href}>
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-ink">
                        {deal.title}
                        {deal.open ? null : (
                          <span className="ml-2 align-middle">
                            <Badge tone="neutral">Closed</Badge>
                          </span>
                        )}
                      </span>
                      <span className="block text-xs text-muted">
                        {deal.stage} ·{" "}
                        {deal.amount == null ? "No value" : companyMoney(deal.amount, deal.currency)}
                        {deal.expectedClose
                          ? ` · Closes ${formatDate(deal.expectedClose, timeZone)}`
                          : " · No close date"}
                        {" · "}
                        {deal.quietDays === 0
                          ? "Active today"
                          : `${deal.quietDays} ${deal.quietDays === 1 ? "day" : "days"} since activity`}
                      </span>
                    </span>
                  </Row>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      {bookingOn ? (
        <Card>
          <CardHeader
            title="Bookings"
            description={
              data.bookings.total === 0
                ? undefined
                : `${data.bookings.total} ${data.bookings.total === 1 ? "appointment" : "appointments"} so far, ${
                    data.bookings.upcoming === 0
                      ? "none coming up"
                      : `${data.bookings.upcoming} coming up`
                  }`
            }
            action={
              <Link href="/calendar" className="text-xs text-accent hover:underline">
                Open the calendar
              </Link>
            }
          />
          <CardBody className="border-t border-hairline">
            {data.bookings.next === null ? (
              <EmptyState
                compact
                icon={CalendarDays}
                title={COMPANY_EMPTY.bookings}
                action={
                  <Button size="sm" variant="secondary" href="/calendar">
                    Open calendar
                  </Button>
                }
              />
            ) : (
              <Row
                href={`/calendar?day=${dateInZone(new Date(data.bookings.next.startsAt), timeZone)}`}
              >
                <span className="min-w-0">
                  <span className="block font-medium text-ink">
                    {formatDate(data.bookings.next.startsAt, timeZone)} at{" "}
                    {timeOf(data.bookings.next.startsAt, timeZone)}
                  </span>
                  <span className="block text-xs text-muted">
                    {data.bookings.next.method} · {data.bookings.next.until}
                  </span>
                </span>
              </Row>
            )}
          </CardBody>
        </Card>
      ) : null}

      <Card className={bookingOn && !messageOn ? "lg:col-span-2" : undefined}>
        <CardHeader title="About" description="The dates, tags and fields this company keeps." />
        <CardBody className="space-y-4 border-t border-hairline">
          <FactList
            rows={[
              ["Created", formatDate(data.about.createdAt, timeZone)],
              [
                "Last activity",
                data.about.lastActivityAt
                  ? formatRelative(data.about.lastActivityAt)
                  : "No activity yet",
              ],
            ]}
          />
          <div>
            <h3 className="text-sm font-medium text-ink">Tags</h3>
            {data.about.tags.length ? (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {data.about.tags.map((tag) => (
                  <Badge key={tag} tone="neutral">
                    {tag}
                  </Badge>
                ))}
              </div>
            ) : (
              <div className="mt-1">
                <EmptyState compact icon={Tags} title={COMPANY_EMPTY.about} />
              </div>
            )}
          </div>
          {data.about.customFields.length ? (
            <div>
              <h3 className="text-sm font-medium text-ink">Custom fields</h3>
              <ul className="mt-1.5 space-y-1 text-sm">
                {data.about.customFields.map((field) => (
                  <li key={`${field.person}-${field.key}`} className="break-words">
                    <span className="text-muted">{field.key}:</span>{" "}
                    <span className="text-ink">{field.value}</span>{" "}
                    <span className="text-xs text-muted">({field.person})</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </CardBody>
      </Card>

      {messageOn ? (
        <Card className={bookingOn ? undefined : "lg:col-span-2"}>
          <CardHeader
            title="Messages"
            description="The last five messages with anyone at this company."
            action={
              <Link href="/messages" className="text-xs text-accent hover:underline">
                All messages
              </Link>
            }
          />
          <CardBody className="border-t border-hairline">
            {data.messages.length === 0 ? (
              <EmptyState
                compact
                icon={MessagesSquare}
                title={COMPANY_EMPTY.messages}
                action={
                  <Button size="sm" variant="secondary" href="/messages">
                    Open messages
                  </Button>
                }
              />
            ) : (
              <ul className="divide-y divide-hairline">
                {data.messages.map((message) => (
                  <li key={message.id}>
                    <Row href={message.whoHref}>
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-ink">{message.who}</span>
                          <Badge tone={message.direction === "inbound" ? "ok" : "neutral"}>
                            {message.direction === "inbound" ? "In" : "Out"}
                          </Badge>
                          <span className="text-xs text-muted">
                            {message.channel === "sms" ? "Text" : "Email"} ·{" "}
                            {formatRelative(message.at)}
                          </span>
                        </span>
                        <span className="mt-0.5 block truncate text-sm text-muted">
                          {message.preview}
                        </span>
                      </span>
                    </Row>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      ) : null}
      </div>
    </div>
  );
}
