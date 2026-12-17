"use client";

import Link from "next/link";
import { Mail } from "lucide-react";
import type { InboxReplyItem } from "@/lib/db/email-replies";
import {
  setReplyReadAction,
  type ReplyReadActionResult,
} from "@/app/(client)/inbox/actions";
import { EmptyState } from "@/components/shared/EmptyState";
import { useOptimisticMutation } from "@/components/shared/useOptimisticMutation";
import { useToast } from "@/components/shared/useToast";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { formatDateTime } from "@/lib/utils/format";

function ReplyRow({
  reply,
  timeZone,
}: {
  reply: InboxReplyItem;
  timeZone: string;
}) {
  const toast = useToast();
  const mark = useOptimisticMutation<boolean, void>({
    value: reply.isRead,
    action: async (next): Promise<ReplyReadActionResult> => {
      const result = await setReplyReadAction(reply.id, next);
      return { error: result.error, value: result.value };
    },
    onSuccess: (next) => {
      if (next) {
        toast.success("Reply marked as read", "It no longer shows as new.");
      } else {
        toast.success("Reply marked as new", "It shows as new again.");
      }
    },
    onError: (error) => {
      toast.error("Not saved", error);
    },
  });

  return (
    <article
      id={`reply-${reply.id}`}
      className="grid min-w-0 gap-3 px-4 py-4 sm:px-5"
      aria-label={`Reply from ${reply.contactName}: ${reply.subject}`}
    >
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold wrap-anywhere text-ink">
            {reply.contactId ? (
              <Link
                href={`/contacts/${reply.contactId}`}
                className="underline-offset-4 hover:underline"
              >
                {reply.contactName}
              </Link>
            ) : (
              reply.contactName
            )}
          </p>
          <p className="text-xs wrap-anywhere text-muted">{reply.fromEmail}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Badge tone={mark.value ? "neutral" : "ok"}>
            {mark.value ? "Read" : "New"}
          </Badge>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="min-h-11"
            isLoading={mark.isPending}
            onClick={() => mark.mutate(!mark.value)}
          >
            {mark.value ? "Mark as new" : "Mark as read"}
          </Button>
        </div>
      </div>
      <div className="min-w-0">
        <h2 className="text-sm font-semibold wrap-anywhere text-ink">
          {reply.subject}
        </h2>
        <p className="mt-1 whitespace-pre-line text-sm leading-6 wrap-anywhere text-muted">
          {reply.preview}
        </p>
      </div>
      <time
        dateTime={reply.receivedAt}
        className="text-xs tabular-nums text-muted"
      >
        {formatDateTime(reply.receivedAt, timeZone)}
      </time>
    </article>
  );
}

export function InboxReplies({
  replies,
  timeZone,
}: {
  replies: InboxReplyItem[];
  timeZone: string;
}) {
  if (replies.length === 0) {
    return (
      <Card>
        <CardBody>
          <EmptyState
            headingLevel={2}
            icon={Mail}
            title="No replies yet."
            description="Replies appear here when a customer writes back to an email your business sent."
          />
        </CardBody>
      </Card>
    );
  }

  return (
    <Card>
      <CardBody flush>
        <div className="divide-y divide-hairline">
          {replies.map((reply) => (
            <ReplyRow key={reply.id} reply={reply} timeZone={timeZone} />
          ))}
        </div>
      </CardBody>
    </Card>
  );
}
