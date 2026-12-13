import Link from "next/link";
import { TicketThread } from "@/components/client/tickets/TicketThread";
import { ClientPageFailure } from "@/components/shared/ClientFailure";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { PageHeader } from "@/components/shared/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { getClientSession } from "@/lib/auth/session";
import { getTenantTicket } from "@/lib/db/tickets";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";
import { RESPONSE_TARGET, ticketPriorityTone, ticketStatusTone } from "@/lib/tickets";
import { formatDateTime } from "@/lib/utils/format";

export const metadata = { title: "Ticket" };

export default async function TicketPage({
  params,
}: {
  params: Promise<{ ticketId: string }>;
}) {
  const { ticketId } = await params;
  const session = await getClientSession();
  if (!session.ok) return <ClientPageFailure error={session.error} />;

  const supabase = await getServerSupabase();
  if (!supabase) return <ClientPageFailure error={{ code: "CRM_CONFIG_MISSING" }} />;

  const loaded = await getTenantTicket(supabase, session.data.tenant.id, ticketId);
  if (!loaded.ok)
    return <ClientPageFailure error={loaded.error} tenantId={session.data.tenant.id} />;
  if (!loaded.data) {
    return (
      <ErrorBox
        error={{ code: "CRM_TICKET_NOT_FOUND" }}
        action={
          <Link href="/support" className="text-sm text-accent underline-offset-2 hover:underline">
            Back to Support
          </Link>
        }
      />
    );
  }

  const { ticket, messages } = loaded.data;

  // The bucket is private, so each attachment gets a short-lived link.
  const admin = getAdminSupabase();
  const paths = [...new Set(messages.flatMap((message) => message.attachments.map((file) => file.path)))];
  let attachmentUrls: Record<string, string> = {};
  if (admin && paths.length > 0) {
    const { data } = await admin.storage.from("ticket-attachments").createSignedUrls(paths, 3600);
    attachmentUrls = Object.fromEntries(
      (data ?? [])
        .filter((row) => row.signedUrl)
        .map((row) => [row.path, row.signedUrl as string]),
    );
  }

  return (
    <>
      <PageHeader
        title={ticket.title}
        description={`${ticket.category} · Opened ${formatDateTime(ticket.created_at)} · Response target ${RESPONSE_TARGET[ticket.priority]}`}
        backHref="/support"
        breadcrumbs={[
          { label: "Support", href: "/support" },
          { label: `PR-${ticket.ticket_number}` },
        ]}
        badges={
          <>
            <Badge tone={ticketStatusTone(ticket.status)}>{ticket.status}</Badge>
            <Badge tone={ticketPriorityTone(ticket.priority)}>{ticket.priority}</Badge>
          </>
        }
      />

      <TicketThread
        ticketId={ticket.id}
        status={ticket.status}
        messages={messages}
        attachmentUrls={attachmentUrls}
      />
    </>
  );
}
