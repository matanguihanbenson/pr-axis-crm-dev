import Link from "next/link";
import {
  ArrowRight,
  BriefcaseBusiness,
  CalendarDays,
  FileText,
  MessagesSquare,
  ReceiptText,
  Tags,
  UserRound,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { AddPersonDialog } from "@/components/client/AddPersonDialog";
import { EmptyState } from "@/components/shared/EmptyState";
import { FactList } from "@/components/shared/FactList";
import {
  COMPANY_EMPTY,
  companyMoney,
  type CompanyContent,
} from "@/lib/db/company-content";
import {
  COMPANY_LINKED_EMPTY,
  type CompanyTimelineData,
} from "@/lib/db/company-timeline";
import type { TimelineMoney } from "@/lib/timeline";
import { dateInZone } from "@/lib/booking";
import { invoiceMoneyWords } from "@/lib/invoice-words";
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

function moneyTotals(rows: TimelineMoney[]): string {
  return rows
    .filter((row) => row.cents > 0)
    .map((row) => invoiceMoneyWords(row.cents, row.currency))
    .join(" + ");
}

function timeOf(value: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

/**
 * The company page body: its linked contacts, deals and invoices, then the
 * company facts, bookings, messages and tags. One read fills every block.
 */
export function CompanyContentBlocks({
  content,
  timeline,
  timeZone,
  enabled,
}: {
  content: CompanyContent;
  timeline: CompanyTimelineData;
  timeZone: string;
  enabled: readonly string[];
}) {
  const company = content.company;
  const companyId = company.id;
  const contactsHref = timeline.actions.contactsHref;
  const dealsHref = "/pipeline";
  const openDeals = timeline.deals.filter((deal) => deal.open);
  const hasDealHistory = timeline.deals.length > 0 || timeline.actions.wonDealCount > 0;
  const openValue = moneyTotals(timeline.actions.openDealTotals);
  const wonValue = moneyTotals(timeline.actions.wonDealTotals);
  const recentQuotes = timeline.quotes.slice(0, 5);
  const recentInvoices = timeline.invoices.slice(0, 5);
  const bookingOn = enabled.includes("appointment");
  const messageOn = enabled.includes("instant_reply");

  return (
    <div className="grid min-w-0 grid-cols-1 items-start gap-4 break-words lg:grid-cols-2">
      <Card>
        <CardHeader
          title="Contacts"
          icon={<Users className="size-4" aria-hidden />}
          description={
            timeline.contacts.length === 0
              ? undefined
              : `${timeline.contacts.length} ${timeline.contacts.length === 1 ? "person" : "people"} at this company`
          }
          action={
            timeline.contacts.length === 0 ? undefined : (
              <AddPersonDialog defaultCompany={company.name} triggerLabel="Add person" />
            )
          }
        />
        <CardBody className="border-t border-hairline">
          {timeline.contacts.length === 0 ? (
            <EmptyState
              compact
              icon={UserRound}
              title={COMPANY_LINKED_EMPTY.contacts}
              action={
                <AddPersonDialog
                  defaultCompany={company.name}
                  triggerLabel="Add the first person"
                />
              }
            />
          ) : (
            <ul className="divide-y divide-hairline">
              {timeline.contacts.map((person) => (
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
                      <span className="mt-0.5 flex flex-wrap gap-1.5">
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

      {timeline.showDeals ? (
        <Card>
          <CardHeader
            title="Deals"
            icon={<BriefcaseBusiness className="size-4" aria-hidden />}
            description={content.openLine ?? undefined}
            action={
              hasDealHistory ? (
                <Link href={dealsHref} className="inline-flex min-h-11 items-center text-xs text-accent hover:underline">
                  Open the pipeline
                </Link>
              ) : null
            }
          />
          <CardBody className="border-t border-hairline">
            {!hasDealHistory ? (
              <EmptyState
                compact
                icon={BriefcaseBusiness}
                title={COMPANY_LINKED_EMPTY.deals}
                action={
                  <Button size="sm" variant="secondary" href="/pipeline">
                    Open pipeline
                  </Button>
                }
              />
            ) : (
              <>
                <p className="border-b border-hairline px-4 py-2 text-xs text-muted">
                  Open value {openValue || "None"} · Won value {wonValue || "None"}
                </p>
                {openDeals.length === 0 ? (
                  <div className="p-4">
                    <EmptyState compact icon={BriefcaseBusiness} title="No open deals yet." />
                  </div>
                ) : (
                  <ul className="divide-y divide-hairline">
                    {openDeals.map((deal) => (
                      <li key={deal.id}>
                        <Row href={deal.href}>
                          <span className="min-w-0">
                            <span className="block truncate font-medium text-ink">
                              {deal.title}
                            </span>
                            <span className="block text-xs text-muted">
                              {deal.stage} ·{" "}
                              {deal.amount == null
                                ? "No value"
                                : companyMoney(deal.amount, deal.currency)}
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
              </>
            )}
          </CardBody>
        </Card>
      ) : null}

      {timeline.showQuotes ? (
        <Card>
          <CardHeader
            title="Quotes"
            icon={<FileText className="size-4" aria-hidden />}
            action={
              timeline.quotes.length ? (
                <Link
                  href={`/quotes?company=${companyId}`}
                  className="inline-flex min-h-11 items-center text-xs text-accent hover:underline"
                >
                  See all quotes
                </Link>
              ) : null
            }
          />
          <CardBody className="border-t border-hairline">
            {recentQuotes.length === 0 ? (
              <EmptyState
                compact
                icon={FileText}
                title={COMPANY_LINKED_EMPTY.quotes}
              />
            ) : (
              <ul className="divide-y divide-hairline">
                {recentQuotes.map((quote) => (
                  <li key={quote.id}>
                    <Row href={quote.href}>
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-ink">{quote.number}</span>
                          <Badge
                            tone={
                              quote.statusWords === "Accepted"
                                ? "ok"
                                : quote.statusWords === "Declined" ||
                                    quote.statusWords === "Expired"
                                  ? "danger"
                                  : "neutral"
                            }
                          >
                            {quote.statusWords}
                          </Badge>
                        </span>
                        <span className="mt-0.5 block text-xs text-muted">
                          {quote.title} · {invoiceMoneyWords(quote.totalCents, quote.currency)}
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

      {timeline.showInvoices ? (
        <Card>
          <CardHeader
            title="Invoices"
            icon={<ReceiptText className="size-4" aria-hidden />}
            action={
              timeline.invoices.length ? (
                <Link
                  href={`/invoices?company=${companyId}`}
                  className="inline-flex min-h-11 items-center text-xs text-accent hover:underline"
                >
                  See all invoices
                </Link>
              ) : null
            }
          />
          <CardBody className="border-t border-hairline">
            {recentInvoices.length === 0 ? (
              <EmptyState
                compact
                icon={ReceiptText}
                title={COMPANY_LINKED_EMPTY.invoices}
                action={
                  <Button size="sm" variant="secondary" href={`/invoices?company=${companyId}`}>
                    Open invoices
                  </Button>
                }
              />
            ) : (
              <ul className="divide-y divide-hairline">
                {recentInvoices.map((invoice) => (
                  <li key={invoice.id}>
                    <Row href={invoice.href}>
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-ink">{invoice.number}</span>
                          <Badge
                            tone={
                              invoice.overdue
                                ? "danger"
                                : invoice.stateWord === "Paid"
                                  ? "ok"
                                  : "neutral"
                            }
                          >
                            {invoice.stateWord}
                          </Badge>
                        </span>
                        <span className="mt-0.5 block text-xs tabular-nums text-muted">
                          {invoice.owedCents > 0
                            ? `${invoiceMoneyWords(invoice.owedCents, invoice.currency)} owed`
                            : "Nothing owed"}
                          {invoice.stateWord === "Paid" || invoice.stateWord === "Void"
                            ? ` · ${invoiceMoneyWords(invoice.totalCents, invoice.currency)} total`
                            : ""}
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

      <Card>
        <CardHeader title="Business" />
        <CardBody className="border-t border-hairline">
          <FactList
            rows={[
              ["Phone", content.company.phone ?? "None"],
              ["Email", content.company.email ?? "None"],
              ["Website", content.company.website ?? "None"],
              ["Notes", content.company.notes ?? "None"],
            ]}
          />
        </CardBody>
      </Card>

      {bookingOn ? (
        <Card>
          <CardHeader
            title="Bookings"
            description={
              content.bookings.total === 0
                ? undefined
                : `${content.bookings.total} ${content.bookings.total === 1 ? "appointment" : "appointments"} so far, ${
                    content.bookings.upcoming === 0
                      ? "none coming up"
                      : `${content.bookings.upcoming} coming up`
                  }`
            }
            action={
              <Link href="/calendar" className="inline-flex min-h-11 items-center text-xs text-accent hover:underline">
                Open the calendar
              </Link>
            }
          />
          <CardBody className="border-t border-hairline">
            {content.bookings.next === null ? (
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
                href={`/calendar?day=${dateInZone(new Date(content.bookings.next.startsAt), timeZone)}`}
              >
                <span className="min-w-0">
                  <span className="block font-medium text-ink">
                    {formatDate(content.bookings.next.startsAt, timeZone)} at{" "}
                    {timeOf(content.bookings.next.startsAt, timeZone)}
                  </span>
                  <span className="block text-xs text-muted">
                    {content.bookings.next.method} · {content.bookings.next.until}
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
              ["Created", formatDate(content.about.createdAt, timeZone)],
              [
                "Last activity",
                content.about.lastActivityAt
                  ? formatRelative(content.about.lastActivityAt)
                  : "No activity yet",
              ],
            ]}
          />
          <div>
            <h3 className="text-sm font-medium text-ink">Tags</h3>
            {content.about.tags.length ? (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {content.about.tags.map((tag) => (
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
          {content.about.customFields.length ? (
            <div>
              <h3 className="text-sm font-medium text-ink">Custom fields</h3>
              <ul className="mt-1.5 space-y-1 text-sm">
                {content.about.customFields.map((field) => (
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
              <Link
                href={contactsHref}
                className="inline-flex min-h-11 items-center text-xs text-accent hover:underline"
              >
                All contacts
              </Link>
            }
          />
          <CardBody className="border-t border-hairline">
            {content.messages.length === 0 ? (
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
                {content.messages.map((message) => (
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
