"use client";

import { PhoneInput } from "@/components/ui/PhoneInput";
import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { DateInput } from "@astryxdesign/core/DateInput";
import type { ISODateString } from "@astryxdesign/core/Calendar";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/Input";
import { Modal } from "@/components/shared/Modal";
import { useToast } from "@/components/shared/useToast";
import {
  loseLeadsAction,
  reopenLeadsAction,
  setLeadsLaterAction,
  updateLeadAction,
  winLeadsAction,
} from "@/app/(client)/leads/actions";
import { LEAD_LOST_REASONS, leadFieldErrors } from "@/lib/leads";
import { TOAST_COPY, toastFailed, toastNotSaved } from "@/lib/toast";

export type LeadActionTarget = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  companyId: string | null;
  companyName: string | null;
  notes: string | null;
  lifecycle: string;
};

export type LeadCloseDialog = "won" | "lost" | "later";
type Dialog = LeadCloseDialog | "edit" | null;

/** The four lead actions, for one lead or for the rows selected on the list. */
export function LeadActions({
  leads,
  onDone,
  initialDialog,
  onDismiss,
  hideEdit = false,
  hideWon = false,
}: {
  leads: LeadActionTarget[];
  onDone?: () => void;
  initialDialog?: LeadCloseDialog;
  onDismiss?: () => void;
  hideEdit?: boolean;
  /** The lead's quote card carries Mark won, so the header keeps it once. */
  hideWon?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const [dialog, setDialog] = useState<Dialog>(initialDialog ?? null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [laterDate, setLaterDate] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [edit, setEdit] = useState({
    name: "",
    phone: "",
    email: "",
    company: "",
    notes: "",
  });

  // The state writers accept an open lead, and reopen_lead accepts a closed or
  // later lead. Each press therefore acts on the rows its writer can take.
  const open = leads.filter((lead) => lead.lifecycle === "lead");
  const closed = leads.filter((lead) => lead.lifecycle !== "lead");
  const count = open.length;
  const closedCount = closed.length;
  const one = leads.length === 1 ? leads[0] : null;
  const single = count === 1 ? open[0] : null;

  function openDialog(next: Dialog) {
    setError(null);
    setFields({});
    if (next === "lost") {
      setReason("");
      setNote("");
    }
    if (next === "later") setLaterDate("");
    if (next === "edit" && one) {
      setEdit({
        name: one.name,
        phone: one.phone ?? "",
        email: one.email ?? "",
        company: one.companyName ?? "",
        notes: one.notes ?? "",
      });
    }
    setDialog(next);
  }

  function close() {
    if (pending) return;
    setDialog(null);
    setError(null);
    setFields({});
    onDismiss?.();
  }

  function finish(closeDialog = true) {
    if (closeDialog) setDialog(null);
    if (closeDialog) onDismiss?.();
    onDone?.();
    // A closed lead leaves this page, so its tab opens; the list refreshes in
    // place and keeps its tab and search.
    if (!pathname.startsWith(`/leads/${leads[0]?.id}`) || leads.length > 1) router.refresh();
  }

  async function run(action: () => Promise<{ error: string | null }>, closeDialog = true) {
    setPending(true);
    setError(null);
    try {
      const result = await action();
      if (result.error) {
        setError(result.error);
        toast.show(toastFailed("change this lead", result.error));
        return;
      }
      finish(closeDialog);
    } finally {
      setPending(false);
    }
  }

  async function markWon() {
    await run(async () => {
      const result = await winLeadsAction(
        open.map((lead) => ({
          id: lead.id,
          companyId: lead.companyId,
          companyName: lead.companyName,
          phone: lead.phone,
          email: lead.email,
        })),
      );
      if (result.error) return result;
      toast.show(
        one
          ? TOAST_COPY.leadWon(single?.name ?? one.name, single?.companyName ?? one.companyName)
          : TOAST_COPY.leadsWon(count),
      );
      if (pathname === `/leads/${one?.id}`) router.push("/leads?tab=won");
      return result;
    });
  }

  async function markLost() {
    if (!reason) {
      setError("Choose one of the six reasons.");
      return;
    }
    if (reason === "Other" && !note.trim()) {
      setError("Add a note to say why the lead was lost.");
      return;
    }
    await run(async () => {
      const result = await loseLeadsAction(
        open.map((lead) => lead.id),
        reason,
        note,
      );
      if (result.error) return result;
      toast.show(one ? TOAST_COPY.leadLost() : TOAST_COPY.leadsLost(count));
      if (pathname === `/leads/${one?.id}`) router.push("/leads?tab=lost");
      return result;
    });
  }

  async function setLater() {
    await run(async () => {
      const result = await setLeadsLaterAction(
        open.map((lead) => lead.id),
        laterDate,
      );
      if (result.error) return result;
      const label = new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
      }).format(new Date(`${laterDate}T12:00:00Z`));
      toast.show(one ? TOAST_COPY.leadLater(label) : TOAST_COPY.leadsLater(count, label));
      if (pathname === `/leads/${one?.id}`) router.push("/leads?tab=later");
      return result;
    });
  }

  async function reopen() {
    await run(async () => {
      const result = await reopenLeadsAction(closed.map((lead) => lead.id));
      if (result.error) return result;
      toast.show(closedCount > 1 ? TOAST_COPY.leadsReopened(closedCount) : TOAST_COPY.leadReopened());
      if (pathname === `/leads/${one?.id}`) router.refresh();
      return result;
    });
  }

  async function saveEdit() {
    if (!one) return;
    setError(null);
    const checked = leadFieldErrors(edit);
    if (Object.keys(checked).length > 0) {
      setFields(checked);
      return;
    }
    const unchanged =
      edit.name.trim() === one.name &&
      edit.phone.trim() === (one.phone ?? "") &&
      edit.email.trim() === (one.email ?? "") &&
      edit.company.trim() === (one.companyName ?? "") &&
      edit.notes.trim() === (one.notes ?? "");
    if (unchanged) {
      setDialog(null);
      return;
    }

    setPending(true);
    try {
      const result = await updateLeadAction(one.id, edit);
      if (result.fields) {
        setFields(result.fields);
        return;
      }
      if (result.error) {
        setError(result.error);
        toast.show(toastNotSaved(saveEdit));
        return;
      }
      toast.show(TOAST_COPY.leadSaved(edit.name.trim()));
      finish();
    } finally {
      setPending(false);
    }
  }

  const bulk = count > 1;

  return (
    <>
      {!initialDialog && <div className="flex flex-wrap items-center gap-2">
        {count > 0 ? (
          <>
            {hideWon ? null : (
              <Button size="sm" variant="secondary" onClick={() => openDialog("won")}>
                Mark won
              </Button>
            )}
            <Button size="sm" variant="secondary" onClick={() => openDialog("lost")}>
              Mark lost
            </Button>
            <Button size="sm" variant="secondary" onClick={() => openDialog("later")}>
              Set later
            </Button>
          </>
        ) : null}
        {closedCount > 0 ? (
          <Button size="sm" variant="secondary" onClick={reopen}>
            {closedCount > 1 ? `Reopen ${closedCount}` : "Reopen"}
          </Button>
        ) : null}
        {one && !hideEdit ? (
          <Button size="sm" variant="secondary" onClick={() => openDialog("edit")}>
            Edit
          </Button>
        ) : null}
      </div>}

      <Modal
        open={dialog === "won"}
        onClose={close}
        title={bulk ? `Mark ${count} leads won` : "Won. Add them to Contacts."}
        width="32rem"
        footer={
          <>
            <Button variant="ghost" onClick={close} disabled={pending}>
              Cancel
            </Button>
            <Button variant="primary" onClick={markWon} disabled={pending}>
              {pending ? "Working" : bulk ? `Mark ${count} won` : "Add to Contacts"}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-sm text-ink">
            {bulk
              ? `${count} leads will move to Contacts.`
              : `${one?.name} will move to Contacts.`}
          </p>
          {error ? (
            <p role="alert" className="text-xs text-danger">
              {error}
            </p>
          ) : null}
        </div>
      </Modal>

      <Modal
        open={dialog === "lost"}
        onClose={close}
        title={bulk ? `Mark ${count} leads lost` : "Why was this lead lost?"}
        width="32rem"
        footer={
          <>
            <Button variant="ghost" onClick={close} disabled={pending}>
              Cancel
            </Button>
            <Button variant="primary" onClick={markLost} disabled={pending || !reason}>
              {pending ? "Working" : bulk ? `Mark ${count} lost` : "Mark lost"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {bulk ? (
            <p className="text-sm text-ink">
              The same reason will be recorded for {count} leads.
            </p>
          ) : null}
          <Select
            label="Reason"
            value={reason}
            options={[
              { value: "", label: "Choose a reason" },
              ...LEAD_LOST_REASONS.map((item) => ({ value: item, label: item })),
            ]}
            onChange={setReason}
          />
          {reason === "Other" ? (
            <Textarea
              label="Add a note"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={2000}
            />
          ) : null}
          {error ? (
            <p role="alert" className="text-xs text-danger">
              {error}
            </p>
          ) : null}
        </div>
      </Modal>

      <Modal
        open={dialog === "later"}
        onClose={close}
        title={bulk ? `Set ${count} leads later` : "When should we come back to this?"}
        width="32rem"
        footer={
          <>
            <Button variant="ghost" onClick={close} disabled={pending}>
              Cancel
            </Button>
            <Button variant="primary" onClick={setLater} disabled={pending || !laterDate}>
              {pending ? "Working" : bulk ? `Set ${count} later` : "Set later"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {bulk ? (
            <p className="text-sm text-ink">
              {count} leads will come back on the date you pick.
            </p>
          ) : null}
          <DateInput
            label="Revisit on"
            value={(laterDate || undefined) as ISODateString | undefined}
            onChange={(value) => setLaterDate(value ?? "")}
          />
          <p className="text-xs text-muted">
            A lead with no date is a lead that gets forgotten, so pick the day you come back to it.
          </p>
          {error ? (
            <p role="alert" className="text-xs text-danger">
              {error}
            </p>
          ) : null}
        </div>
      </Modal>

      <Modal
        open={dialog === "edit"}
        onClose={close}
        title="Edit lead"
        width="38.75rem"
        footer={
          <>
            <Button variant="ghost" onClick={close} disabled={pending}>
              Cancel
            </Button>
            <Button variant="primary" onClick={saveEdit} disabled={pending}>
              {pending ? "Saving" : "Save lead"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Name"
              value={edit.name}
              onChange={(event) => {
                setEdit((current) => ({ ...current, name: event.target.value }));
                setFields((current) => ({ ...current, name: "" }));
              }}
              error={fields.name}
              maxLength={120}
              required
            />
            <PhoneInput
              label="Phone"
              value={edit.phone}
              onChange={phoneValue => {
                setEdit((current) => ({ ...current, phone: phoneValue }));
                setFields((current) => ({ ...current, phone: "" }));
              }}
              error={fields.phone}
              maxLength={40}
              required
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Email"
              type="email"
              value={edit.email}
              onChange={(event) => {
                setEdit((current) => ({ ...current, email: event.target.value }));
                setFields((current) => ({ ...current, email: "" }));
              }}
              error={fields.email}
              maxLength={200}
            />
            <Input
              label="Company"
              value={edit.company}
              onChange={(event) =>
                setEdit((current) => ({ ...current, company: event.target.value }))
              }
              maxLength={120}
            />
          </div>
          <Textarea
            label="Notes"
            value={edit.notes}
            onChange={(event) => setEdit((current) => ({ ...current, notes: event.target.value }))}
            maxLength={2000}
          />
          {error ? (
            <p role="alert" className="text-xs text-danger">
              {error}
            </p>
          ) : null}
        </div>
      </Modal>
    </>
  );
}
