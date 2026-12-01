import type { Metadata } from "next";
import { MessageSquare } from "lucide-react";
import Link from "next/link";
import { InboxList } from "@/components/client/InboxList";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession } from "@/lib/auth/session";
import { listThreads } from "@/lib/db/messages";
import { getServerSupabase } from "@/lib/supabase/server";
import { info as replyInfo } from "@/features/instant_reply/info";

export const metadata: Metadata = { title: "Messages" };

export default async function MessagesPage() {
  const session = await getClientSession();
  if (!session.ok) return <ErrorBox error={session.error} />;

  const { tenant, role } = session.data;
  await requireFeatureEnabled(tenant.id, "instant_reply", "messages");

  const supabase = await getServerSupabase();
  if (!supabase) {
    return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} showCode={role === "praxis_admin"} />;
  }

  const threads = await listThreads(supabase, tenant.id);
  if (!threads.ok) return <ErrorBox error={threads.error} />;

  const failed = threads.data.filter((thread) => thread.failed).length;

  return (
    <>
      <PageHeader
        title="Messages"
        description="Every text and email, grouped by the person it belongs to."
        info={
          <InfoPopover
            title={replyInfo.title}
            label="Messages"
            body="This is one inbox. Replies the system sends on your behalf appear here too, marked with the automation that sent them. A failed message shows the reason, so you can fix the number or the wording."
          />
        }
      />

      {failed > 0 ? (
        <div className="mb-4">
          <ErrorBox
            error={{ code: "CRM_SMS_SEND_FAILED" }}
            action={<span className="text-xs text-muted">{failed} messages failed to send.</span>}
          />
        </div>
      ) : null}

      {threads.data.length === 0 ? (
        <EmptyState
          icon={MessageSquare}
          title="No messages yet"
          description="When a text or email goes out, or someone replies, the conversation appears here. Open a contact to see the full history."
          action={
            <Link href="/contacts" className="text-xs text-accent hover:underline">
              Open contacts
            </Link>
          }
        />
      ) : (
        <InboxList threads={threads.data} contactHref={(contactId) => `/contacts/${contactId}`} />
      )}
    </>
  );
}
