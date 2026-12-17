import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ClientPageFailure } from "@/components/shared/ClientFailure";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageHeader } from "@/components/shared/PageHeader";
import { InboxReplies } from "@/components/client/InboxReplies";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession } from "@/lib/auth/session";
import { listInboxReplies } from "@/lib/db/email-replies";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Replies" };

const INFO_BODY =
  "Replies appear here when a customer writes back to an email your business sent. Replies only arrive after the inbound address is set up for your sending domain. The reply text is shown as plain text, and links in it are never run.";

export default async function InboxPage() {
  const session = await getClientSession();
  if (!session.ok) return <ClientPageFailure error={session.error} />;

  const { tenant, role } = session.data;
  if (role !== "client_admin") notFound();
  await requireFeatureEnabled(tenant.id, "instant_reply", "messages");

  const supabase = await getServerSupabase();
  if (!supabase) return <ClientPageFailure error={{ code: "CRM_CONFIG_MISSING" }} />;

  const replies = await listInboxReplies(supabase, tenant.id);
  if (!replies.ok) {
    return (
      <ClientPageFailure
        error={replies.error}
        tenantId={tenant.id}
        module="instant_reply"
      />
    );
  }

  const timeZone = tenant.timezone ?? "Asia/Manila";

  return (
    <>
      <PageHeader
        title="Replies"
        description="Customer replies to emails your business sent."
        info={<InfoPopover title="About replies" label="About replies" body={INFO_BODY} />}
      />
      <InboxReplies replies={replies.data} timeZone={timeZone} />
    </>
  );
}
