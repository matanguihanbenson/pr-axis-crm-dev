import Link from "next/link";
import { BriefcaseBusiness, CalendarDays, History } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/shared/EmptyState";
import type { ConversationSide as Side } from "@/lib/db/conversations";
import { formatRelative } from "@/lib/utils/format";

function Row({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="block min-h-11 py-1.5 text-sm hover:text-accent">
      {children}
    </Link>
  );
}

export function ConversationSide({ side }: { side: Side }) {
  return (
    <Card>
      <CardHeader title="About this person" />
      <CardBody className="space-y-4 border-t border-hairline">
        <section aria-label="Next booking">
          <h3 className="text-xs text-muted">Next booking</h3>
          {side.booking ? (
            <Row href={`/booking/details/${side.booking.id}`}>
              <span className="block font-medium text-ink">{side.booking.when}</span>
              <span className="block text-xs text-muted">{side.booking.method}</span>
            </Row>
          ) : (
            <EmptyState compact icon={CalendarDays} title="No booking is coming up." />
          )}
        </section>

        <section aria-label="Open deal">
          <h3 className="text-xs text-muted">Open deal</h3>
          {side.deal ? (
            <Row href={side.deal.href}>
              <span className="block font-medium text-ink">{side.deal.title}</span>
              <span className="block text-xs text-muted">
                {side.deal.stage} · {side.deal.value}
              </span>
            </Row>
          ) : (
            <EmptyState compact icon={BriefcaseBusiness} title="No open deal." />
          )}
        </section>

        <section aria-label="Last activity">
          <h3 className="text-xs text-muted">Last thing</h3>
          {side.lastThing ? (
            side.lastThing.href ? (
              <Row href={side.lastThing.href}>
                <span className="block text-ink">{side.lastThing.text}</span>
                <span className="block text-xs text-muted">{formatRelative(side.lastThing.at)}</span>
              </Row>
            ) : (
              <div className="min-h-11 py-1.5">
                <span className="block text-sm text-ink">{side.lastThing.text}</span>
                <span className="block text-xs text-muted">{formatRelative(side.lastThing.at)}</span>
              </div>
            )
          ) : (
            <EmptyState compact icon={History} title="Nothing has happened with this person yet." />
          )}
        </section>
      </CardBody>
    </Card>
  );
}
