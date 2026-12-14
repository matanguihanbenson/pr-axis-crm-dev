import Link from "next/link";
import { LifeBuoy, Plus } from "lucide-react";
import { ClientPageFailure } from "@/components/shared/ClientFailure";
import { EmptyState } from "@/components/shared/EmptyState";
import { PageHeader } from "@/components/shared/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { SupportFilters } from "@/components/client/SupportFilters";
import { getClientSession } from "@/lib/auth/session";
import { listTenantTickets } from "@/lib/db/tickets";
import { getServerSupabase } from "@/lib/supabase/server";
import {
  TICKET_STATUSES,
  ticketPriorityTone,
  ticketStatusTone,
  type TicketStatus,
} from "@/lib/tickets";
import { formatRelative } from "@/lib/utils/format";

export const metadata = { title: "Support" };

export default async function SupportPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string }>;
}) {
  const params = await searchParams;
  const session = await getClientSession();
  if (!session.ok) return <ClientPageFailure error={session.error} />;

  const supabase = await getServerSupabase();
  if (!supabase) return <ClientPageFailure error={{ code: "CRM_CONFIG_MISSING" }} />;

  const status = TICKET_STATUSES.includes(params.status as TicketStatus)
    ? (params.status as TicketStatus)
    : undefined;

  const tickets = await listTenantTickets(supabase, session.data.tenant.id, {
    status,
    search: params.q,
  });

  if (!tickets.ok)
    return <ClientPageFailure error={tickets.error} tenantId={session.data.tenant.id} />;

  const filtered = Boolean(status || params.q);

  return (
    <>
      <PageHeader
        title="Support"
        description="Browse guides before submitting a ticket. Your answer might already be there."
        actions={
          <>
            <Button size="sm" variant="secondary" href="/support/guides">
              Browse guides
            </Button>
            <Button
              size="sm"
              variant="primary"
              href="/support/new"
              icon={<Plus className="size-4" aria-hidden />}
            >
              New ticket
            </Button>
          </>
        }
      />

      <Card>
        <CardBody flush>
          <SupportFilters
            statuses={TICKET_STATUSES}
            initial={{ q: params.q ?? "", status: params.status ?? "" }}
          />

          {tickets.data.length === 0 ? (
            <EmptyState
              headingLevel={2}
              icon={LifeBuoy}
              title={filtered ? "No tickets match" : "No tickets yet"}
              description={
                filtered
                  ? "Try another status or search word."
                  : "If something is wrong or you need help, submit a ticket and we will reply."
              }
              action={
                filtered ? (
                  <Button href="/support">Clear filters</Button>
                ) : (
                  <Button variant="primary" href="/support/new">
                    New ticket
                  </Button>
                )
              }
            />
          ) : (
            <ul className="divide-y divide-hairline">
              {tickets.data.map((ticket) => (
                <li key={ticket.id}>
                  <Link
                    href={`/support/${ticket.id}`}
                    className="group flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 hover:bg-raised/50"
                  >
                    <hgroup className="min-w-0">
                      <h2 className="text-sm font-medium wrap-anywhere text-ink group-hover:underline">{ticket.title}</h2>
                      <p className="mt-1 text-xs wrap-anywhere text-muted">
                        PR-{ticket.ticket_number} · {ticket.category} · Updated {formatRelative(ticket.updated_at)}
                      </p>
                    </hgroup>
                    <span className="flex flex-wrap items-center gap-2">
                      <Badge tone={ticketStatusTone(ticket.status)}>{ticket.status}</Badge>
                      <Badge tone={ticketPriorityTone(ticket.priority)}>{ticket.priority}</Badge>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </>
  );
}
