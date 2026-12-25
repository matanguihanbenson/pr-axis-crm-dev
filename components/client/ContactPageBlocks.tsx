import Link from "next/link";
import { ArrowRight, BriefcaseBusiness, CalendarDays, FileText, History, Mail, MessagesSquare, ReceiptText, StickyNote, UserRound } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/shared/EmptyState";
import { LinkedInvoiceList, LinkedQuoteList } from "@/components/shared/LinkedRecordLists";
import { ContactOverview } from "./ContactOverview";
import { InvoiceRepeats } from "./invoices/InvoiceRepeats";
import { ContactNoteForm } from "./ContactNoteForm";
import { ProjectsBlock } from "./projects/ProjectsBlock";
import { CONTACT_EMPTY, type ContactPage } from "@/lib/db/contact-page";
import { CONTACT_LINKED_EMPTY, type ContactTimelineData } from "@/lib/db/contact-timeline";
import type { CustomerInvoiceRepeat } from "@/lib/db/customer-invoice-repeats";
import type { Project } from "@/lib/db/projects";
import { PROJECTS_EMPTY } from "@/lib/projects";
import { formatDate, formatRelative, titleCase } from "@/lib/utils/format";
import { formatMoney } from "@/lib/utils/money";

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

export function ContactPageBlocks({
  data,
  timeZone,
  canBook,
  hasTasks,
  hasMessages,
  hasPipeline,
  hasProjects = false,
  hasQuotes = false,
  hasMail = false,
  showActivity = false,
  invoiceRepeats = [],
  canWriteInvoices = false,
  projects = [],
  hoursByProject = null,
  currency = null,
  peers = [],
  timeline = null,
  children,
}: {
  data: ContactPage;
  timeZone: string;
  canBook: boolean;
  hasTasks: boolean;
  hasMessages: boolean;
  hasPipeline: boolean;
  hasProjects?: boolean;
  hasQuotes?: boolean;
  hasMail?: boolean;
  showActivity?: boolean;
  invoiceRepeats?: CustomerInvoiceRepeat[];
  canWriteInvoices?: boolean;
  projects?: Project[];
  hoursByProject?: Record<string, { totalMinutes: number }> | null;
  currency?: string | null;
  peers?: Array<{ id: string; name: string; matchedOn: "phone" | "email" }>;
  timeline?: ContactTimelineData | null;
  children?: React.ReactNode;
}) {
  const { contact } = data;
  const messageSearch = `/messages?c=${contact.id}`;
  const totalLabel = data.totals.length
    ? data.totals.map((total) => formatMoney(total.amount, total.currency)).join(" + ")
    : null;

  return (
    <div className="grid min-w-0 grid-cols-1 items-start gap-4 break-words lg:grid-cols-2">
      {peers.length ? (
        <Card className="lg:col-span-2">
          <CardBody className="space-y-1">
            {peers.map((peer) => (
              <p key={peer.id} className="text-sm text-ink">
                {peer.matchedOn === "email"
                  ? "Another person on your list has this email address: "
                  : "Another person on your list has this phone number: "}
                <Link href={`/contacts/${peer.id}`} className="font-medium text-accent hover:underline">
                  {peer.name}
                </Link>
                .
              </p>
            ))}
          </CardBody>
        </Card>
      ) : null}

      {hasProjects ? (
        <ProjectsBlock
          className="lg:col-span-2"
          projects={projects}
          timeZone={timeZone}
          currency={currency}
          emptyLine={PROJECTS_EMPTY.contact}
          hoursByProject={hoursByProject}
          defaultContact={{ id: contact.id, label: contact.name }}
        />
      ) : null}

      {hasQuotes ? (
        <InvoiceRepeats
          repeats={invoiceRepeats}
          canWrite={canWriteInvoices}
          context="customer"
        />
      ) : null}

      {hasPipeline && <ContactOverview deals={data.deals} contactId={contact.id} hasTasks={hasTasks} />}
      {(canBook || data.nextBooking) && <Card>
        <CardHeader title="Next booking" icon={<CalendarDays className="size-4" aria-hidden />} />
        <CardBody className="border-t border-hairline">
          {data.nextBooking ? (
            <Row href={canBook ? `/booking/details/${data.nextBooking.id}` : `/contacts/${contact.id}?tab=visits`}>
              <span className="min-w-0">
                <span className="block font-medium text-ink">{data.nextBooking.until}</span>
                <span className="block text-xs text-muted">
                  {data.nextBooking.method} · {titleCase(data.nextBooking.status)}
                </span>
              </span>
            </Row>
          ) : (
            <EmptyState
              compact
              icon={CalendarDays}
              title={CONTACT_EMPTY.booking}
              action={canBook ? (
                <Button size="sm" variant="secondary" href="/booking">
                  Open bookings
                </Button>
              ) : undefined}
            />
          )}
        </CardBody>
      </Card>}

      <Card>
        <CardHeader title="Status at a glance" icon={<UserRound className="size-4" aria-hidden />}
          action={!hasPipeline && hasTasks && <Button href={`/tasks?person=${contact.id}`} size="sm">Tasks</Button>}
        />
        <CardBody className="border-t border-hairline">
          {data.company ? (
            <p className="mb-3 text-sm text-ink">
              Company:{" "}
              <Link href={`/companies/${data.company.id}`} className="text-accent hover:underline">
                {data.company.name}
              </Link>
            </p>
          ) : null}
          {data.status.length === 0 ? (
            <EmptyState compact icon={UserRound} title={CONTACT_EMPTY.status} />
          ) : (
            <ul className="flex flex-wrap gap-1.5">
              {data.status.map((word) => (
                <li key={word}>
                  <Badge tone="neutral">{word}</Badge>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      {timeline?.showQuotes ? (
        <Card>
          <CardHeader title="Quotes" icon={<FileText className="size-4" aria-hidden />} />
          <CardBody className="border-t border-hairline">
            <LinkedQuoteList
              quotes={timeline.quotes.slice(0, 5)}
              emptyLine={CONTACT_LINKED_EMPTY.quotes}
            />
          </CardBody>
        </Card>
      ) : null}

      {timeline?.showInvoices ? (
        <Card>
          <CardHeader title="Invoices" icon={<ReceiptText className="size-4" aria-hidden />} />
          <CardBody className="border-t border-hairline">
            <LinkedInvoiceList
              invoices={timeline.invoices.slice(0, 5)}
              emptyLine={CONTACT_LINKED_EMPTY.invoices}
            />
          </CardBody>
        </Card>
      ) : null}

      {hasPipeline && <Card>
        <CardHeader
          icon={<BriefcaseBusiness className="size-4" aria-hidden />}
          title="Open deals"
          description={totalLabel ? `Open value: ${totalLabel}` : undefined}
        />
        <CardBody className="border-t border-hairline">
          {data.deals.length === 0 ? (
            <EmptyState
              compact
              icon={BriefcaseBusiness}
              title={CONTACT_EMPTY.deals}
              action={<Button size="sm" variant="secondary" href="/pipeline">Open pipeline</Button>}
            />
          ) : (
            <ul className="divide-y divide-hairline">
              {data.deals.map((deal) => (
                <li key={deal.id}>
                  <Row href={deal.href}>
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-ink">{deal.title}</span>
                      <span className="block text-xs text-muted">
                        {deal.stage} ·{" "}
                        {deal.amount == null
                          ? "No value"
                          : formatMoney(deal.amount, deal.currency ?? "USD")}{" "}
                        · {deal.quietDays === 0 ? "Active today" : `${deal.quietDays} days since activity`}
                      </span>
                    </span>
                  </Row>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>}

      <section id="contact-note" className="min-w-0">
      <Card>
        <CardHeader title="Notes and tags" icon={<StickyNote className="size-4" aria-hidden />} />
        <CardBody className="space-y-4 border-t border-hairline">
          <div>
            <h3 className="text-sm font-medium text-ink">Note</h3>
            <ContactNoteForm
              contactId={contact.id}
              name={contact.name}
              phone={contact.phone ?? ""}
              email={contact.email ?? ""}
              note={contact.notes ?? ""}
              savedLabel={contact.notes ? `Saved ${formatDate(contact.updated_at, timeZone)}` : null}
              emptySentence={CONTACT_EMPTY.note}
            />
          </div>
          <div>
            <h3 className="text-sm font-medium text-ink">Tags</h3>
            {data.tags.length ? (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {data.tags.map((tag) => (
                  <Badge key={tag} tone="neutral">
                    {tag}
                  </Badge>
                ))}
              </div>
            ) : (
              <div className="mt-1">
                <EmptyState compact icon={StickyNote} title={CONTACT_EMPTY.tags} />
              </div>
            )}
          </div>
        </CardBody>
      </Card>
      </section>

      {children}

      {hasMessages && <Card>
        <CardHeader
          icon={<MessagesSquare className="size-4" aria-hidden />}
          title="Recent messages"
          action={
            data.messages.length ? (
              <Link href={messageSearch} className="text-xs text-accent hover:underline">
                All messages
              </Link>
            ) : null
          }
        />
        <CardBody className="border-t border-hairline">
          {data.messages.length === 0 ? (
            <EmptyState
              compact
              icon={MessagesSquare}
              title={CONTACT_EMPTY.messages}
              action={<Button size="sm" variant="secondary" href={messageSearch}>Open messages</Button>}
            />
          ) : (
            <ul className="divide-y divide-hairline">
              {data.messages.map((message) => (
                <li key={message.id}>
                  <Row href={messageSearch}>
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-2 text-xs text-muted">
                        <Badge tone={message.direction === "inbound" ? "ok" : "neutral"}>
                          {message.direction === "inbound" ? "In" : "Out"}
                        </Badge>
                        <span>{message.channel === "sms" ? "Text" : "Email"}</span>
                        <span>{formatRelative(message.at)}</span>
                      </span>
                      <span className="mt-0.5 block truncate text-ink">{message.preview}</span>
                    </span>
                  </Row>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>}

      {hasMail ? (
        <Card>
          <CardHeader
            title="Emails"
            icon={<Mail className="size-4" aria-hidden />}
            description="The last held or sent email for this person."
          />
          <CardBody className="border-t border-hairline">
            {data.mail === null ? (
              <EmptyState compact icon={Mail} title={CONTACT_EMPTY.mail} />
            ) : (
              <Row href={data.mail.href}>
                <span className="min-w-0">
                  <span className="block font-medium text-ink wrap-anywhere">{data.mail.subject}</span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted">
                    <Badge tone={data.mail.stateWords === "Held" ? "warn" : "neutral"}>
                      {data.mail.stateWords}
                    </Badge>
                    <span>{formatRelative(data.mail.at)}</span>
                  </span>
                </span>
              </Row>
            )}
          </CardBody>
        </Card>
      ) : null}

      {showActivity ? (
        <Card className="lg:col-span-2">
          <CardHeader
            title="Recent activity"
            icon={<History className="size-4" aria-hidden />}
            action={<Link className="text-xs text-accent hover:underline" href={`/contacts/${contact.id}?tab=activity`}>Open timeline</Link>}
            description="Changes to this person, who made them and when."
          />
          <CardBody className="border-t border-hairline">
            {data.activityLog.length === 0 ? (
              <EmptyState compact icon={History} title={CONTACT_EMPTY.activityLog} />
            ) : (
              <ul className="divide-y divide-hairline">
                {data.activityLog.map((line) => (
                  <li key={line.id} className="min-h-11 py-2">
                    <span className="block text-sm text-ink">{line.sentence}</span>
                    <span className="block text-xs text-muted">
                      {line.actor} · {formatRelative(line.at)}
                    </span>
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
