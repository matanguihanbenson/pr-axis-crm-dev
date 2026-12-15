import Link from "next/link";
import { Inbox } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody } from "@/components/ui/Card";
import { EmptyState } from "@/components/shared/EmptyState";
import type { Thread } from "@/lib/db/messages";
import { formatRelative } from "@/lib/utils/format";

/**
 * The inbox rows. `contactHref` is omitted in preview mode, where opening a
 * contact would leave the preview and land in the tenant's own app.
 */
export function InboxList({
  threads,
  contactHref,
}: {
  threads: Thread[];
  contactHref?: (contactId: string) => string;
}) {
  if (threads.length === 0) {
    return <EmptyState compact icon={Inbox} title="No messages yet." />;
  }

  return (
    <Card>
      <ul className="divide-y divide-hairline">
        {threads.map((thread) => {
          const body = (
            <>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <p className="truncate text-sm font-medium text-ink">{thread.contactName}</p>
                  <Badge tone="neutral">{thread.channel === "sms" ? "Text" : "Email"}</Badge>
                  {thread.failed ? <Badge tone="danger">Failed</Badge> : null}
                </div>
                <p className="mt-0.5 truncate text-sm text-muted">{thread.lastBody}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2 text-[0.6875rem] text-muted">
                <span>{thread.status}</span>
                <span>·</span>
                <span>{formatRelative(thread.lastAt)}</span>
              </div>
            </>
          );
          const className =
            "flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-between";
          return (
            <li key={thread.contactId}>
              {contactHref ? (
                <Link href={contactHref(thread.contactId)} className={`${className} hover:bg-raised/50`}>
                  {body}
                </Link>
              ) : (
                <div className={className}>{body}</div>
              )}
            </li>
          );
        })}
      </ul>
      <CardBody className="border-t border-hairline py-2">
        <p className="text-xs text-muted">
          Open a conversation to see every message, booking, and automation in order.
        </p>
      </CardBody>
    </Card>
  );
}
