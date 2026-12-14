import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { FactList } from "@/components/shared/FactList";
import {
  COMPANY_EMPTY,
  companyMoney,
  type CompanyContent,
} from "@/lib/db/company-content";
import { dateInZone } from "@/lib/booking";
import { formatDate, formatRelative } from "@/lib/utils/format";

function Empty({ children }: { children: string }) {
  return <p className="text-sm text-muted">{children}</p>;
}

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
            <Empty>{COMPANY_EMPTY.people}</Empty>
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
            <Empty>{COMPANY_EMPTY.deals}</Empty>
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
              <Empty>{COMPANY_EMPTY.bookings}</Empty>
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
                <Empty>{COMPANY_EMPTY.about}</Empty>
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
              <Empty>{COMPANY_EMPTY.messages}</Empty>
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
  );
}
