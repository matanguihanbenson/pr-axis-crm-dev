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
        <ul className="space-y-3">
          {tickets.data.map((ticket) => (
            <li key={ticket.id}>
              <Card>
                <CardBody className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-muted">PR-{ticket.ticket_number}</span>
                      <Badge tone={ticketStatusTone(ticket.status)}>{ticket.status}</Badge>
                      <Badge tone={ticketPriorityTone(ticket.priority)}>{ticket.priority}</Badge>
                    </div>
                    <Link
                      href={`/support/${ticket.id}`}
                      className="mt-1 block font-medium text-ink underline-offset-2 hover:underline"
                    >
                      {ticket.title}
                    </Link>
                    <p className="mt-1 text-xs text-muted">
                      {ticket.category} · Updated {formatRelative(ticket.updated_at)}
                    </p>
                  </div>
                </CardBody>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
