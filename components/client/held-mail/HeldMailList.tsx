"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, Inbox, RotateCcw, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { EmptyState } from "@/components/shared/EmptyState";
import { Modal } from "@/components/shared/Modal";
import { useToast } from "@/components/shared/useToast";
import {
  closeHeldMailAction,
  openHeldMailAction,
  retryHeldMailAction,
} from "@/app/(client)/held-mail/actions";
import type { HeldMailBody as HeldMailBodyData, HeldMailItem, HeldMailView } from "@/lib/db/held-mail";
import { HELD_COPY, heldDateTimeText } from "@/lib/mail/held";
import { HeldMailBody } from "./HeldMailBody";

function statusLabel(row: HeldMailItem): string {
  if (row.status === "sent") return "Sent";
  if (row.status === "sending") return HELD_COPY.sending;
  if (row.status === "closed") return "Marked as closed";
  return "Waiting to go out";
}

function statusTone(row: HeldMailItem): "neutral" | "ok" | "warn" {
  if (row.status === "sent") return "ok";
  if (row.status === "closed") return "neutral";
  return "warn";
}

/**
 * The held-mail list. A row leaves this view the moment it is closed or sent,
 * and a second press can only read the server's already-closed or already-gone
 * sentence. Close always goes through the shared confirmation dialog with the
 * irreversible warning, and the body opens as text in the shared modal.
 */
export function HeldMailList({
  rows,
  view,
  timeZone,
}: {
  rows: HeldMailItem[];
  view: HeldMailView;
  timeZone: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [items, setItems] = useState(rows);
  const [pending, setPending] = useState<{ id: string; action: "retry" | "close" } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [bodyOpen, setBodyOpen] = useState(false);
  const [bodyLoading, setBodyLoading] = useState(false);
  const [bodyError, setBodyError] = useState<string | null>(null);
  const [bodyMail, setBodyMail] = useState<HeldMailBodyData | null>(null);

  useEffect(() => {
    setItems(rows);
  }, [rows]);

  function removeRow(id: string) {
    setItems((current) => current.filter((row) => row.id !== id));
  }

  function clearError(id: string) {
    setErrors((current) => {
      if (!(id in current)) return current;
      const next = { ...current };
      delete next[id];
      return next;
    });
  }

  async function openBody(row: HeldMailItem) {
    setBodyOpen(true);
    setBodyLoading(true);
    setBodyError(null);
    setBodyMail(null);
    try {
      const result = await openHeldMailAction(row.id);
      if (result.ok) {
        setBodyMail(result.mail);
      } else {
        setBodyError(result.message);
      }
    } finally {
      setBodyLoading(false);
    }
  }

  async function retry(row: HeldMailItem) {
    setPending({ id: row.id, action: "retry" });
    clearError(row.id);
    try {
      const result = await retryHeldMailAction(row.id);
      if (result.ok) {
        toast.success("Message sent", result.message);
        removeRow(row.id);
        router.refresh();
        return;
      }
      if (result.status === "sending") {
        toast.info(result.message, "Nothing else was done.");
        router.refresh();
        return;
      }
      if (result.status === "already_closed" || result.status === "already_gone") {
        toast.info(result.message, "Nothing else was done.");
        removeRow(row.id);
        router.refresh();
        return;
      }
      if (result.status === "missing") {
        toast.error("Not found", result.message);
        removeRow(row.id);
        router.refresh();
        return;
      }
      setErrors((current) => ({ ...current, [row.id]: result.message }));
      toast.error("Not sent", result.message);
    } finally {
      setPending(null);
    }
  }

  async function close(row: HeldMailItem) {
    setPending({ id: row.id, action: "close" });
    clearError(row.id);
    try {
      const result = await closeHeldMailAction(row.id);
      if (result.ok) {
        toast.success("Message closed", result.message);
        removeRow(row.id);
        router.refresh();
        return;
      }
      if (result.status === "sending") {
        toast.info(result.message, "Nothing else was done.");
        router.refresh();
        return;
      }
      if (result.status === "already_closed" || result.status === "already_gone") {
        toast.info(result.message, "Nothing else was done.");
        removeRow(row.id);
        router.refresh();
        return;
      }
      if (result.status === "missing") {
        toast.error("Not found", result.message);
        removeRow(row.id);
        router.refresh();
        return;
      }
      setErrors((current) => ({ ...current, [row.id]: result.message }));
      toast.error("Not closed", result.message);
    } finally {
      setPending(null);
    }
  }

  const confirmRow = confirmId ? (items.find((row) => row.id === confirmId) ?? null) : null;

  return (
    <>
      {items.length === 0 ? (
        <Card>
          <EmptyState
            headingLevel={2}
            icon={view === "waiting" ? Inbox : Eye}
            title={view === "waiting" ? HELD_COPY.emptyWaitingTitle : HELD_COPY.emptyClosedTitle}
            description={
              view === "waiting"
                ? HELD_COPY.emptyWaitingDescription
                : HELD_COPY.emptyClosedDescription
            }
          />
        </Card>
      ) : (
        <Card>
          <CardBody className="py-1">
            <ul className="divide-y divide-hairline">
              {items.map((row) => {
                const busy = pending?.id === row.id;
                const rowError = errors[row.id];
                return (
                  <li key={row.id} className="py-3 first:pt-2 last:pb-2">
                    <div className="flex min-w-0 flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex min-w-0 flex-wrap items-center gap-2">
                          <h2 className="min-w-0 break-words text-sm font-semibold text-ink">
                            {row.subject || "No subject"}
                          </h2>
                          <Badge tone={statusTone(row)}>{statusLabel(row)}</Badge>
                        </div>
                        <p className="text-xs wrap-anywhere text-muted">
                          {row.status === "sending" ? HELD_COPY.sendingHint : row.reasonText}
                        </p>
                        <dl className="grid gap-x-4 gap-y-1 text-xs sm:grid-cols-2">
                          <div className="flex min-w-0 gap-1">
                            <dt className="shrink-0 text-muted">For</dt>
                            <dd className="min-w-0 break-all text-ink">{row.recipient}</dd>
                          </div>
                          <div className="flex min-w-0 gap-1">
                            <dt className="shrink-0 text-muted">From</dt>
                            <dd className="min-w-0 break-all text-ink">{row.sender}</dd>
                          </div>
                          <div className="flex min-w-0 gap-1">
                            <dt className="shrink-0 text-muted">Kind</dt>
                            <dd className="min-w-0 text-ink">{row.kindLabel}</dd>
                          </div>
                          <div className="flex min-w-0 gap-1">
                            <dt className="shrink-0 text-muted">
                              {row.status === "waiting" || row.status === "sending"
                                ? "Held"
                                : "Dealt with"}
                            </dt>
                            <dd className="min-w-0 tabular-nums text-ink">
                              <time
                                dateTime={
                                  row.status === "waiting" || row.status === "sending"
                                    ? row.heldAt
                                    : (row.handledAt ?? row.heldAt)
                                }
                              >
                                {heldDateTimeText(
                                  row.status === "waiting" || row.status === "sending"
                                    ? row.heldAt
                                    : (row.handledAt ?? row.heldAt),
                                  timeZone,
                                )}
                              </time>
                            </dd>
                          </div>
                        </dl>
                        {rowError ? (
                          <p role="alert" className="text-xs wrap-anywhere text-danger">
                            {rowError}
                          </p>
                        ) : null}
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-2 lg:justify-end">
                        <Button
                          size="sm"
                          variant="secondary"
                          icon={<Eye aria-hidden className="size-4" />}
                          onClick={() => void openBody(row)}
                          disabled={busy}
                        >
                          {HELD_COPY.seeMail}
                        </Button>
                        {view === "waiting" ? (
                          <>
                            <Button
                              size="sm"
                              variant="secondary"
                              icon={<RotateCcw aria-hidden className="size-4" />}
                              onClick={() => void retry(row)}
                              disabled={busy || row.status === "sending"}
                            >
                              {pending?.id === row.id && pending.action === "retry"
                                ? "Trying"
                                : HELD_COPY.tryAgain}
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              icon={<XCircle aria-hidden className="size-4" />}
                              onClick={() => setConfirmId(row.id)}
                              disabled={busy || row.status === "sending"}
                            >
                              {HELD_COPY.markClosed}
                            </Button>
                          </>
                        ) : null}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </CardBody>
        </Card>
      )}

      <ConfirmDialog
        open={confirmRow !== null}
        title={HELD_COPY.markClosed}
        description={HELD_COPY.closeWarning}
        confirmLabel={HELD_COPY.markClosed}
        destructive
        onClose={() => setConfirmId(null)}
        onConfirm={async () => {
          if (confirmRow) await close(confirmRow);
        }}
      />

      <Modal
        open={bodyOpen}
        onClose={() => setBodyOpen(false)}
        title={HELD_COPY.seeMail}
        description="The message as it arrived."
        width="42rem"
        purpose="info"
        footer={
          <Button size="sm" variant="secondary" onClick={() => setBodyOpen(false)}>
            Close
          </Button>
        }
      >
        {bodyLoading ? (
          <p className="text-sm text-muted">Loading the message.</p>
        ) : bodyError ? (
          <p role="alert" className="text-sm text-danger">
            {bodyError}
          </p>
        ) : bodyMail ? (
          <HeldMailBody mail={bodyMail} dateText={heldDateTimeText(bodyMail.heldAt, timeZone)} />
        ) : null}
      </Modal>
    </>
  );
}
