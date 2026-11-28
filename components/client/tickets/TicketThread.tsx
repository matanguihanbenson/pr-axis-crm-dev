"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Paperclip } from "lucide-react";
import { replyAction, setTicketStatusAction } from "@/app/(client)/support/actions";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { Textarea } from "@/components/ui/Input";
import type { TicketMessage } from "@/lib/db/tickets";
import { TOAST_COPY, toastFailed } from "@/lib/toast";
import type { TicketStatus } from "@/lib/tickets";
import { formatDateTime } from "@/lib/utils/format";

const ROLE_LABEL: Record<TicketMessage["author_role"], string> = {
  client: "You",
  admin: "pr-axis support",
  system: "History",
};

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function TicketThread({
  ticketId,
  status,
  messages,
  attachmentUrls,
}: {
  ticketId: string;
  status: TicketStatus;
  messages: TicketMessage[];
  attachmentUrls: Record<string, string>;
}) {
  const router = useRouter();
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [statusPending, startStatus] = useTransition();

  function changeStatus(next: "Open" | "Resolved" | "Closed") {
    startStatus(async () => {
      setError(null);
      const result = await setTicketStatusAction(ticketId, next);
      if (result.error) {
        setError(result.error);
        toast.show(toastFailed("change the ticket status", result.error));
        return;
      }
      toast.show(next === "Closed" ? TOAST_COPY.ticketClosed() : TOAST_COPY.ticketReopened());
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <ol className="space-y-3">
        {messages.map((message) =>
          message.author_role === "system" ? (
            <li key={message.id} className="text-center text-xs text-muted">
              {message.body}
            </li>
          ) : (
            <li key={message.id}>
              <Card>
                <CardBody className="space-y-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-sm font-semibold text-ink">
                      {ROLE_LABEL[message.author_role]}
                    </span>
                    <span className="text-xs text-muted">{formatDateTime(message.created_at)}</span>
                  </div>
                  <p className="whitespace-pre-wrap text-sm text-ink">{message.body}</p>
                  {message.attachments.length > 0 ? (
                    <ul className="space-y-1">
                      {message.attachments.map((file) => (
                        <li key={file.path}>
                          <a
                            href={attachmentUrls[file.path] ?? undefined}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 text-xs text-accent underline-offset-2 hover:underline"
                          >
                            <Paperclip className="size-3.5" aria-hidden />
                            {file.name} ({formatSize(file.size)})
                          </a>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </CardBody>
              </Card>
            </li>
          ),
        )}
      </ol>

      <Card>
        <CardBody>
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const formData = new FormData(form);
              formData.set("ticketId", ticketId);
              startTransition(async () => {
                setError(null);
                const result = await replyAction(formData);
                if (result.error) {
                  setError(result.error);
                  toast.show(toastFailed("send the reply", result.error));
                  return;
                }
                form.reset();
                toast.show(TOAST_COPY.ticketReplied());
                router.refresh();
              });
            }}
          >
            <Textarea label="Write a reply" name="body" required />
            <label className="block space-y-1">
              <span className="text-xs text-muted">Attachments</span>
              <input
                type="file"
                name="files"
                multiple
                accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,text/csv,text/plain"
                className="block w-full text-sm text-muted file:mr-3 file:rounded-control file:border file:border-hairline file:bg-raised file:px-3 file:py-1.5 file:text-sm file:text-ink"
              />
              <span className="block text-xs text-muted">Up to 5 files, 10 MB each.</span>
            </label>

            {error ? (
              <p role="alert" className="text-xs text-danger">
                {error}
              </p>
            ) : null}

            <div className="flex justify-end">
              <Button type="submit" disabled={pending}>
                Send
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>

      <div className="flex flex-wrap gap-2">
        {status === "Resolved" ? (
          <Button variant="primary" disabled={statusPending} onClick={() => changeStatus("Closed")}>
            Mark as resolved
          </Button>
        ) : null}
        {status === "Resolved" || status === "Closed" ? (
          <Button variant="secondary" disabled={statusPending} onClick={() => changeStatus("Open")}>
            Reopen
          </Button>
        ) : null}
        {status !== "Closed" ? (
          <Button variant="secondary" disabled={statusPending} onClick={() => changeStatus("Closed")}>
            Close
          </Button>
        ) : null}
      </div>
    </div>
  );
}
