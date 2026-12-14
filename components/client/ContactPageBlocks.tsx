import Link from "next/link";
import { ArrowRight, CalendarDays, MessageSquare, StickyNote } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ContactNoteForm } from "./ContactNoteForm";
import { CONTACT_EMPTY, type ContactPage } from "@/lib/db/contact-page";
import { formatDate, formatRelative, titleCase } from "@/lib/utils/format";
import { formatMoney } from "@/lib/utils/money";

const STATUS_TONE: Record<string, "neutral" | "ok" | "warn" | "danger"> = {
  booked: "neutral",
  confirmed: "ok",
  completed: "ok",
  no_show: "danger",
  cancelled: "warn",
};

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

/**
 * The six blocks of the contact page, top to bottom. Each block reads its rows
 * from one query family and says one plain sentence when it has nothing, so no
 * block is ever an empty box.
 */
export function ContactPageBlocks({
  data,
  timeZone,
  canBook,
  peers = [],
}: {
  data: ContactPage;
  timeZone: string;
  canBook: boolean;
  peers?: Array<{ id: string; name: string; matchedOn: "phone" | "email" }>;
}) {
  const { contact } = data;
  const messageSearch = `/messages?q=${encodeURIComponent(contact.name)}`;
  const totalLabel = data.totals.length
    ? data.totals.map((total) => formatMoney(total.amount, total.currency)).join(" + ")
    : null;

  return (
    <div className="space-y-4">
      {peers.length ? (
        <Card>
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

      <Card>
        <CardHeader title="Next booking" />
        <CardBody className="border-t border-hairline">
          {data.nextBooking ? (
            <Row href={`/booking/details/${data.nextBooking.id}`}>
              <span className="min-w-0">
                <span className="block font-medium text-ink">{data.nextBooking.until}</span>
                <span className="block text-xs text-muted">
                  {data.nextBooking.method} · {titleCase(data.nextBooking.status)}
                </span>
              </span>
            </Row>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Empty>{CONTACT_EMPTY.booking}</Empty>
              {canBook ? (
                <Button size="sm" variant="secondary" href="/booking">
                  Book them in
                </Button>
              ) : null}
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader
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
            <Empty>{CONTACT_EMPTY.messages}</Empty>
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
      </Card>

      <Card>
        <CardHeader
          title="Deals"
          description={totalLabel ? `Open value: ${totalLabel}` : undefined}
        />
        <CardBody className="border-t border-hairline">
          {data.deals.length === 0 ? (
            <Empty>{CONTACT_EMPTY.deals}</Empty>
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
      </Card>

      <Card>
        <CardHeader title="Notes and tags" />
        <CardBody className="space-y-4 border-t border-hairline">
          <div>
            <h3 className="text-sm font-medium text-ink">Note</h3>
            {contact.notes ? (
              <>
                <p className="mt-1 whitespace-pre-line text-sm text-ink">{contact.notes}</p>
                <p className="mt-1 text-xs text-muted">Saved {formatDate(contact.updated_at, timeZone)}</p>
              </>
            ) : (
              <div className="mt-1">
                <Empty>{CONTACT_EMPTY.note}</Empty>
              </div>
            )}
            <ContactNoteForm
              contactId={contact.id}
              name={contact.name}
              phone={contact.phone ?? ""}
              email={contact.email ?? ""}
              note={contact.notes ?? ""}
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
                <Empty>{CONTACT_EMPTY.tags}</Empty>
              </div>
            )}
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Activity"
          description="Bookings, messages, deals and reviews, newest first."
        />
        <CardBody className="border-t border-hairline">
          {data.activity.length === 0 ? (
            <Empty>{CONTACT_EMPTY.activity}</Empty>
          ) : (
            <ul className="divide-y divide-hairline">
              {data.activity.map((line) => (
                <li key={line.key}>
                  {line.href ? (
                    <Row href={line.href}>
                      <span className="min-w-0">
                        <span className={`block text-sm ${line.failed ? "text-danger" : "text-ink"}`}>
                          {line.text}
                        </span>
                        <span className="block text-xs text-muted">{formatRelative(line.at)}</span>
                      </span>
                    </Row>
                  ) : (
                    <div className="min-h-11 py-2">
                      <span className={`block text-sm ${line.failed ? "text-danger" : "text-ink"}`}>
                        {line.text}
                      </span>
                      <span className="block text-xs text-muted">{formatRelative(line.at)}</span>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Status at a glance" />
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
            <Empty>{CONTACT_EMPTY.status}</Empty>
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
    </div>
  );
}
