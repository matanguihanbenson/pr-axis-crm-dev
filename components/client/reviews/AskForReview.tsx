"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/shared/Modal";
import { useToast } from "@/components/shared/useToast";
import { askAllForReviewAction, askForReviewAction } from "@/app/(client)/reviews/actions";
import { askAllLabel, askAllQuestion } from "@/lib/db/reviews";

type RowState = { status: "sent" | "failed" | "already"; message: string } | null;

/**
 * One ask per row. The screen shows the server's answer, so a failure never
 * reads as a send, and a second press inside the same day reads "Already asked
 * today." from the server.
 */
export function AskForReviewButton({ contactId, name }: { contactId: string; name: string }) {
  const router = useRouter();
  const toast = useToast();
  const [state, setState] = useState<RowState>(null);
  const [pending, setPending] = useState(false);

  async function ask() {
    setPending(true);
    try {
      const result = await askForReviewAction(contactId);
      if (result.status === "sent") {
        setState({ status: "sent", message: result.message });
        toast.success("Review request sent", `${name} was asked for a review.`);
        router.refresh();
        return;
      }
      if (result.status === "already") {
        setState({ status: "already", message: result.message });
        toast.info("Already asked today.", "Nothing was sent.");
        router.refresh();
        return;
      }
      setState({ status: "failed", message: result.message });
      toast.error("Not sent", result.message);
    } finally {
      setPending(false);
    }
  }

  if (state?.status === "sent" || state?.status === "already") {
    return <p className="text-xs text-muted">{state.message}</p>;
  }

  return (
    <span className="flex min-w-0 flex-col items-end gap-1">
      <Button size="sm" variant="secondary" onClick={ask} disabled={pending}>
        {pending ? "Sending" : state?.status === "failed" ? "Try again" : "Ask for a review"}
      </Button>
      {state?.status === "failed" ? (
        <span role="alert" className="max-w-56 text-right text-xs text-danger">
          Not sent. {state.message}
        </span>
      ) : null}
    </span>
  );
}

/**
 * The whole block. The confirmation names the count before anything sends, and
 * the server asks one person at a time.
 */
export function AskAllButton({ contactIds }: { contactIds: string[] }) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const count = contactIds.length;

  async function askAll() {
    setPending(true);
    try {
      const result = await askAllForReviewAction(contactIds);
      setOpen(false);
      const asked = result.sent + result.already;
      if (result.failed === 0) {
        toast.success(
          "Review requests sent",
          `${asked} ${asked === 1 ? "person was" : "people were"} asked.`,
        );
      } else {
        toast.error(
          "Some requests were not sent",
          `${result.sent} sent, ${result.failed} not sent. Each row below says why.`,
        );
      }
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)} disabled={pending}>
        {askAllLabel(count)}
      </Button>
      <Modal
        open={open}
        onClose={() => {
          if (!pending) setOpen(false);
        }}
        title={askAllQuestion(count)}
        width="31.25rem"
        purpose="info"
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button variant="primary" onClick={askAll} disabled={pending}>
              {pending ? "Asking" : askAllLabel(count)}
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink">
          Each person gets the email one at a time. If one does not send, the rest still go out, and
          the row says which one stayed.
        </p>
      </Modal>
    </>
  );
}
