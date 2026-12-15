import Link from "next/link";
import { MessagesSquare } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/shared/EmptyState";
import { TeamCompose } from "./TeamCompose";
import type { ConversationThread } from "@/lib/db/conversations";
import { formatDateTime } from "@/lib/utils/format";

export function ConversationView({
  thread,
  timeZone,
  contactHref,
  canSend,
}: {
  thread: ConversationThread;
  timeZone: string;
  contactHref?: string;
  canSend: boolean;
}) {
  return (
    <Card>
      <CardHeader
        title={thread.contact?.name ?? "Team messages"}
        description={
          thread.contact
            ? [thread.contact.company?.name, thread.contact.phone, thread.contact.email]
                .filter(Boolean)
                .join(" · ")
            : "Messages for the people in your workspace."
        }
        action={
          contactHref ? (
            <Link href={contactHref} className="text-xs text-accent hover:underline">
              Open contact
            </Link>
          ) : null
        }
      />
      <CardBody className="border-t border-hairline">
        {thread.messages.length === 0 ? (
          <EmptyState
            compact
            icon={MessagesSquare}
            title="No message has been sent in this conversation yet."
          />
        ) : (
          <ol className="space-y-4">
            {thread.messages.map((message) => {
              const inbound = message.direction === "inbound";
              return (
                <li key={message.id} className={inbound ? "" : "sm:pl-8"}>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                    <Badge tone={inbound ? "ok" : "neutral"}>{inbound ? "In" : "Out"}</Badge>
                    <span>{message.channel === "sms" ? "Text" : message.channel === "email" ? "Email" : "Team"}</span>
                    <time dateTime={message.at}>{formatDateTime(message.at, timeZone)}</time>
                    {message.failed ? <Badge tone="danger">Failed</Badge> : null}
                  </div>
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink">{message.body}</p>
                </li>
              );
            })}
          </ol>
        )}
        {thread.kind === "team" && canSend ? <TeamCompose /> : null}
      </CardBody>
    </Card>
  );
}
