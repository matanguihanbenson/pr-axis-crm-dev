import type { Metadata } from "next";
import { Mail } from "lucide-react";
import { AdminPageFailure } from "@/components/admin/AdminFailure";
import { EmptyState } from "@/components/shared/EmptyState";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, CardBody } from "@/components/ui/Card";
import { getAdminSession } from "@/lib/auth/session";
import { listUnmatchedReplies } from "@/lib/db/email-replies";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { formatDateTime } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Replies" };

const INFO_BODY =
  "These are inbound email replies that could not be matched to a business, so no client can see them. The recipient address did not name a business, or the sender email was not a contact in that business. The reply body is plain text only and links in it are never run.";

export default async function AdminRepliesPage() {
  const session = await getAdminSession();
  if (!session.ok) return <AdminPageFailure error={session.error} />;

  const admin = getAdminSupabase();
  if (!admin) return <AdminPageFailure error={{ code: "CRM_CONFIG_MISSING" }} />;

  const replies = await listUnmatchedReplies(admin);
  if (!replies.ok) return <AdminPageFailure error={replies.error} />;

  return (
    <>
      <PageHeader
        title="Replies"
        description="Inbound email replies that could not be matched to a business."
        info={<InfoPopover title="About unmatched replies" label="About unmatched replies" body={INFO_BODY} />}
      />
      {replies.data.length === 0 ? (
        <Card>
          <CardBody>
            <EmptyState
              headingLevel={2}
              icon={Mail}
              title="No unmatched replies."
              description="A reply appears here only when it could not be matched to a business."
            />
          </CardBody>
        </Card>
      ) : (
        <div className="grid min-w-0 gap-4">
          {replies.data.map((reply) => (
            <Card key={reply.id}>
              <CardBody className="grid min-w-0 gap-2">
                <p className="text-sm font-medium text-ink">
                  This reply could not be matched to a business.
                </p>
                <p className="text-xs wrap-anywhere text-muted">
                  From {reply.fromName ? `${reply.fromName} <${reply.fromEmail}>` : reply.fromEmail} to{" "}
                  {reply.toAddress}
                </p>
                <h2 className="text-sm font-semibold wrap-anywhere text-ink">
                  {reply.subject}
                </h2>
                <p className="whitespace-pre-line text-sm leading-6 wrap-anywhere text-muted">
                  {reply.preview}
                </p>
                <time
                  dateTime={reply.receivedAt}
                  className="text-xs tabular-nums text-muted"
                >
                  {formatDateTime(reply.receivedAt, "Asia/Manila")}
                </time>
              </CardBody>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
