"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  listFailedMessagesForAdmin,
  openTenantBookingPage,
  resendFailedMessage,
  sendTestMessage,
  setTenantWorkflowsPaused,
  type FailedMessageRow,
} from "@/app/(admin)/admin/clients/actions";
import { ActionPanel } from "@/components/admin/clients/admin-actions/ActionPanel";
import { CircleCheck, Workflow } from "lucide-react";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { EmptyState } from "@/components/shared/EmptyState";
import { Modal } from "@/components/shared/Modal";
import { useToast } from "@/components/shared/useToast";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { TOAST_COPY, toastFailed } from "@/lib/toast";
import { formatDateTime } from "@/lib/utils/format";

type DialogKind = "pause" | "resume" | "resend" | "test" | null;

const CHANNEL_LABEL = { sms: "SMS", email: "Email" } as const;

export function AutomationsGroup({
  tenantId,
  businessName,
  paused,
}: {
  tenantId: string;
  businessName: string;
  paused: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState<FailedMessageRow[]>([]);
  const [failedLoading, setFailedLoading] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pendingTest, setPendingTest] = useState(false);
  const [pendingResend, setPendingResend] = useState(false);

  const selected = failed.find((row) => row.id === selectedId) ?? null;

  async function testBookingPage() {
    // The tab is opened before the await so the browser counts it as part of
    // the click, then pointed at the page once the audit row is written.
    const tab = window.open("about:blank", "_blank");
    setPendingTest(true);
    const result = await openTenantBookingPage(tenantId);
    setPendingTest(false);
    if (result.error || !result.url) {
      tab?.close();
      const message = result.error ?? "The booking page could not be opened.";
      setError(message);
      toast.show(toastFailed("open the booking page", message));
      return;
    }
    toast.show(TOAST_COPY.bookingPageOpened());
    if (tab) tab.location.href = result.url;
  }

  function close() {
    setDialog(null);
    setError(null);
    setSelectedId(null);
  }

  async function loadFailed() {
    setFailedLoading(true);
    const result = await listFailedMessagesForAdmin(tenantId);
    setFailedLoading(false);
    if (result.error) {
      setError(result.error);
      toast.show(toastFailed("read the failed messages", result.error));
      return;
    }
    setFailed(result.messages);
    setSelectedId(result.messages[0]?.id ?? null);
  }

  async function run(
    work: () => Promise<{ error: string | null }>,
    done: () => void,
    failureAction: string,
  ) {
    setError(null);
    const result = await work();
    if (result.error) {
      setError(result.error);
      toast.show(toastFailed(failureAction, result.error));
      return;
    }
    done();
    close();
    router.refresh();
  }

  return (
    <ActionPanel
      icon={Workflow}
      title="Automations"
      description="Pause the client's workflows, or run them again when something goes wrong."
      meta={
        <Badge tone={paused ? "warn" : "ok"}>
          {paused ? "Paused" : "Running"}
        </Badge>
      }
    >

      {error && dialog === null ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          onClick={() => setDialog(paused ? "resume" : "pause")}
        >
          {paused ? "Resume all workflows" : "Pause all workflows"}
        </Button>
        <Button
          variant="secondary"
          onClick={() => {
            setFailed([]);
            setSelectedId(null);
            setDialog("resend");
            void loadFailed();
          }}
        >
          Resend a failed message
        </Button>
        <Button variant="secondary" onClick={() => setDialog("test")}>
          Send a test message
        </Button>
        <Button variant="secondary" disabled={pendingTest} onClick={testBookingPage}>
          Test the booking page
        </Button>
      </div>

      <ConfirmDialog
        open={dialog === "pause"}
        title="Pause all workflows?"
        description={`Pause all workflows for ${businessName}? No automation will run until you resume them. Missed calls, replies, reminders, and follow-ups will all stop.`}
        confirmLabel="Pause all workflows"
        destructive
        onClose={close}
        onConfirm={() =>
          run(
            () => setTenantWorkflowsPaused(tenantId, true),
            () => toast.show(TOAST_COPY.workflowsPaused(businessName)),
            "pause the workflows",
          )
        }
      />

      <ConfirmDialog
        open={dialog === "resume"}
        title="Resume all workflows?"
        description={`Resume all workflows for ${businessName}? Missed calls, replies, reminders, and follow-ups will run again.`}
        confirmLabel="Resume all workflows"
        destructive={false}
        onClose={close}
        onConfirm={() =>
          run(
            () => setTenantWorkflowsPaused(tenantId, false),
            () => toast.show(TOAST_COPY.workflowsResumed(businessName)),
            "resume the workflows",
          )
        }
      />

      <ConfirmDialog
        open={dialog === "test"}
        title="Send a test message?"
        description={`This is a test message from pr-axis for ${businessName}. Your messaging is working.`}
        confirmLabel="Send test message"
        destructive={false}
        onClose={close}
        onConfirm={() =>
          run(
            () => sendTestMessage(tenantId),
            () => toast.show(TOAST_COPY.testMessageSent(businessName)),
            "send the test message",
          )
        }
      />

      <Modal
        open={dialog === "resend"}
        onClose={close}
        title="Resend a failed message"
        description={`Failed sends from the last 7 days for ${businessName}.`}
        footer={
          <>
            <Button variant="ghost" onClick={close}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={!selected || pendingResend}
              onClick={() => {
                if (!selected) return;
                setPendingResend(true);
                void run(
                  () => resendFailedMessage(tenantId, selected.id),
                  () => toast.show(TOAST_COPY.messageResent(CHANNEL_LABEL[selected.channel])),
                  "resend the message",
                ).finally(() => setPendingResend(false));
              }}
            >
              Resend
            </Button>
          </>
        }
      >
        {failedLoading ? <p className="text-sm text-muted">Loading failed messages.</p> : null}

        {!failedLoading && failed.length === 0 ? (
          <EmptyState
            compact
            icon={CircleCheck}
            title="No failed messages in the last 7 days."
          />
        ) : null}

        {failed.length > 0 ? (
          <ul className="max-h-72 space-y-2 overflow-y-auto">
            {failed.map((message) => (
              <li key={message.id}>
                <button
                  type="button"
                  onClick={() => setSelectedId(message.id)}
                  className={`w-full rounded-control border px-3 py-2 text-left ${
                    message.id === selectedId
                      ? "border-accent/60 bg-raised"
                      : "border-hairline"
                  }`}
                >
                  <span className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm text-ink">
                      Failed {formatDateTime(message.created_at)}
                    </span>
                    <Badge tone="neutral">{CHANNEL_LABEL[message.channel]}</Badge>
                  </span>
                  <span className="mt-1 block text-xs text-muted">Last status {message.status}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        {selected ? (
          <div className="mt-3 space-y-1 rounded-control border border-hairline px-3 py-2">
            <p className="text-sm text-ink">
              The {CHANNEL_LABEL[selected.channel]} to the customer failed at{" "}
              {formatDateTime(selected.created_at)}.
            </p>
            <p className="text-xs text-muted">
              Resend the same message? The body and the recipient are not shown.
            </p>
          </div>
        ) : null}

        {error ? (
          <p role="alert" className="mt-3 text-xs text-danger">
            {error}
          </p>
        ) : null}
      </Modal>
    </ActionPanel>
  );
}
