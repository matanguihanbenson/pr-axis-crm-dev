import { ClientPageFailure } from "@/components/shared/ClientFailure";
import { PageHeader } from "@/components/shared/PageHeader";
import { NewTicketForm } from "@/components/client/tickets/NewTicketForm";
import { getClientSession } from "@/lib/auth/session";
import { TICKET_CATEGORIES, type TicketCategory } from "@/lib/tickets";

export const metadata = { title: "New ticket" };

export default async function NewTicketPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string }>;
}) {
  const params = await searchParams;
  const session = await getClientSession();
  if (!session.ok) return <ClientPageFailure error={session.error} />;

  // A guide's "Submit a ticket" link carries its category, so the form opens on it.
  const category = TICKET_CATEGORIES.includes(params.category as TicketCategory)
    ? (params.category as TicketCategory)
    : "General";

  return (
    <>
      <PageHeader
        title="New ticket"
        description="Tell us what is wrong. Screenshots and the exact wording of any error help us fix it faster."
      />
      <NewTicketForm defaultCategory={category} />
    </>
  );
}
