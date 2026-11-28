import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { TicketThread } from "@/components/client/tickets/TicketThread";
import { ErrorBox } from "@/components/shared/ErrorBox";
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
  if (!session.ok) return <ErrorBox error={session.error} />;

  const supabase = await getServerSupabase();
  if (!supabase) return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} />;

  const loaded = await getTenantTicket(supabase, session.data.tenant.id, ticketId);
  if (!loaded.ok) return <ErrorBox error={loaded.error} />;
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
      <Link
        href="/support"
        className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Support
      </Link>

      <header className="mb-6 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted">PR-{ticket.ticket_number}</span>
          <Badge tone={ticketStatusTone(ticket.status)}>{ticket.status}</Badge>
          <Badge tone={ticketPriorityTone(ticket.priority)}>{ticket.priority}</Badge>
        </div>
        <h1 className="text-xl font-semibold text-ink">{ticket.title}</h1>
        <p className="text-xs text-muted">
          {ticket.category} · Opened {formatDateTime(ticket.created_at)} · Response target{" "}
          {RESPONSE_TARGET[ticket.priority]}
        </p>
      </header>

      <TicketThread
        ticketId={ticket.id}
        status={ticket.status}
        messages={messages}
        attachmentUrls={attachmentUrls}
      />
    </>
  );
}
