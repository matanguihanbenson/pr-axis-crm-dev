"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DateInput } from "@astryxdesign/core/DateInput";
import type { ISODateString } from "@astryxdesign/core/Calendar";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Modal } from "@/components/shared/Modal";
import { useToast } from "@/components/shared/useToast";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Input, Select } from "@/components/ui/Input";
import {
  createInvoiceRepeatAction,
  setInvoiceRepeatStateAction,
} from "@/app/(client)/invoices/actions";
import type { CustomerInvoiceRepeat } from "@/lib/db/customer-invoice-repeats";
import {
  INVOICE_REPEAT,
  INVOICE_REPEAT_EVERY_TWO_WEEKS,
  INVOICE_REPEAT_FREQUENCY_OPTIONS,
  INVOICE_REPEAT_MAX_WEEKS,
  INVOICE_REPEAT_MODE_OPTIONS,
  isInvoiceRepeatFrequency,
  isInvoiceRepeatMode,
  isValidIsoDay,
  repeatRuleWords,
  repeatSummaryWords,
  type InvoiceRepeatFrequency,
  type InvoiceRepeatMode,
  type InvoiceRepeatState,
} from "@/lib/invoice-repeats";
import { formatDate } from "@/lib/utils/format";

export function InvoiceRepeats({
  repeats,
  canWrite,
  context,
  sourceInvoiceId,
  sourceCustomerName,
  sourceTotalCents,
  sourceCurrency,
  today,
}: {
  repeats: CustomerInvoiceRepeat[];
  canWrite: boolean;
  context: "invoice" | "customer";
  sourceInvoiceId?: string;
  sourceCustomerName?: string | null;
  sourceTotalCents?: number;
  sourceCurrency?: string | null;
  today?: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [frequency, setFrequency] = useState<InvoiceRepeatFrequency>("monthly");
  const [intervalWeeks, setIntervalWeeks] = useState("2");
  const [mode, setMode] = useState<InvoiceRepeatMode>("draft");
  const [firstDate, setFirstDate] = useState(today ?? "");
  const [endsAfter, setEndsAfter] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stopRepeat, setStopRepeat] = useState<CustomerInvoiceRepeat | null>(null);

  function openDialog() {
    setFrequency("monthly");
    setIntervalWeeks("2");
    setMode("draft");
    setFirstDate(today ?? "");
    setEndsAfter("");
    setError(null);
    setOpen(true);
  }

  async function save() {
    if (!sourceInvoiceId) return;
    setError(null);
    if (!isValidIsoDay(firstDate)) {
      setError(INVOICE_REPEAT.badDay);
      return;
    }
    if (today && firstDate < today) {
      setError(INVOICE_REPEAT.pastDay);
      return;
    }
    const limit = endsAfter.trim() === "" ? null : Number(endsAfter);
    if (limit !== null && (!Number.isInteger(limit) || limit < 1 || limit > 999)) {
      setError(INVOICE_REPEAT.badEnds);
      return;
    }
    const weeks = Number(intervalWeeks);
    if (
      frequency === "weeks" &&
      (!Number.isInteger(weeks) || weeks < 1 || weeks > INVOICE_REPEAT_MAX_WEEKS)
    ) {
      setError(INVOICE_REPEAT.badWeeks);
      return;
    }
    setPending("save");
    try {
      const result = await createInvoiceRepeatAction(sourceInvoiceId, {
        frequency,
        firstDate,
        endsAfter: limit,
        intervalWeeks: frequency === "weeks" ? weeks : 1,
        mode,
      });
      if (result.error) {
        setError(result.error);
        toast.error("Not saved", result.error);
        return;
      }
      toast.success(INVOICE_REPEAT.saved, INVOICE_REPEAT.savedDetail);
      setOpen(false);
      router.refresh();
    } catch {
      setError(INVOICE_REPEAT.failed);
      toast.error("Not saved", INVOICE_REPEAT.failed);
    } finally {
      setPending(null);
    }
  }

  async function changeState(repeat: CustomerInvoiceRepeat, state: InvoiceRepeatState) {
    setError(null);
    setPending(`${repeat.id}:${state}`);
    try {
      const result = await setInvoiceRepeatStateAction(repeat.id, state);
      if (result.error) {
        setError(result.error);
        toast.error("Not saved", result.error);
        return;
      }
      if (state === "active") {
        toast.success(INVOICE_REPEAT.resumeDone, INVOICE_REPEAT.resumeDetail);
      } else if (state === "paused") {
        toast.success(INVOICE_REPEAT.pauseDone, INVOICE_REPEAT.pauseDetail);
      } else {
        toast.success(INVOICE_REPEAT.stoppedToast, INVOICE_REPEAT.stoppedDetail);
      }
      router.refresh();
    } catch {
      setError(INVOICE_REPEAT.stateFailed);
      toast.error("Not saved", INVOICE_REPEAT.stateFailed);
    } finally {
      setPending(null);
    }
  }

  const canCreate = Boolean(canWrite && sourceInvoiceId);
  const showPreview = isValidIsoDay(firstDate);

  return (
    <Card>
      <CardHeader
        title={INVOICE_REPEAT.title}
        action={
          canCreate ? (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="min-h-11 sm:min-h-0"
              onClick={openDialog}
            >
              {INVOICE_REPEAT.press}
            </Button>
          ) : null
        }
      />
      <CardBody className="space-y-3 border-t border-hairline">
        {repeats.length === 0 ? (
          <p className="text-xs text-muted">
            {context === "invoice" ? INVOICE_REPEAT.empty : INVOICE_REPEAT.customerEmpty}
          </p>
        ) : (
          <ul className="divide-y divide-hairline rounded-control border border-hairline">
            {repeats.map((repeat) => {
              const busy = pending !== null;
              return (
                <li key={repeat.id} className="space-y-2 px-3 py-2 text-sm">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium text-ink wrap-anywhere">{repeat.customerName}</p>
                      <p className="text-xs text-muted wrap-anywhere">
                        {repeatRuleWords({
                          customerName: repeat.customerName,
                          totalCents: repeat.totalCents,
                          currency: repeat.currency,
                          frequency: repeat.frequency,
                          intervalWeeks: repeat.intervalWeeks,
                          firstDate: repeat.firstDate,
                        })}
                      </p>
                      <p className="text-xs text-muted">
                        {repeat.mode === "send"
                          ? "Each copy is sent on the day."
                          : "Each copy opens as a draft."}
                      </p>
                      <p className="text-xs tabular-nums text-muted">
                        {repeatSummaryWords({
                          frequency: repeat.frequency,
                          nextDate: repeat.nextDate,
                          state: repeat.state,
                          copiesMade: repeat.copiesMade,
                          endsAfter: repeat.endsAfter,
                          intervalWeeks: repeat.intervalWeeks,
                        })}
                      </p>
                      {repeat.pausedReason ? (
                        <p className="text-xs text-muted wrap-anywhere">
                          {INVOICE_REPEAT.pausedReasonTitle}: {repeat.pausedReason}
                        </p>
                      ) : null}
                    </div>
                    <Badge
                      tone={
                        repeat.state === "active"
                          ? "ok"
                          : repeat.state === "paused"
                            ? "warn"
                            : "neutral"
                      }
                    >
                      {INVOICE_REPEAT[repeat.state]}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs tabular-nums text-muted">
                      {repeat.state === "stopped"
                        ? INVOICE_REPEAT.stopped
                        : `${INVOICE_REPEAT.next}: ${formatDate(repeat.nextDate, "UTC")}`}
                    </p>
                    <div className="flex flex-wrap items-center gap-1">
                      {context === "customer" && repeat.invoiceId ? (
                        <Button
                          href={`/invoices/${repeat.invoiceId}`}
                          size="sm"
                          variant="ghost"
                          className="min-h-11 sm:min-h-0"
                        >
                          {repeat.invoiceNumber ?? "Invoice"}
                        </Button>
                      ) : null}
                      {canWrite && repeat.state !== "stopped" ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          className="min-h-11 sm:min-h-0"
                          disabled={busy}
                          isLoading={pending === `${repeat.id}:${repeat.state === "active" ? "paused" : "active"}`}
                          onClick={() =>
                            void changeState(
                              repeat,
                              repeat.state === "active" ? "paused" : "active",
                            )
                          }
                        >
                          {repeat.state === "active" ? INVOICE_REPEAT.pause : INVOICE_REPEAT.resume}
                        </Button>
                      ) : null}
                      {canWrite && repeat.state !== "stopped" ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="min-h-11 sm:min-h-0"
                          disabled={busy}
                          onClick={() => setStopRepeat(repeat)}
                        >
                          {INVOICE_REPEAT.stop}
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {error ? (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        ) : null}
      </CardBody>

      {canCreate ? (
        <Modal
          open={open}
          onClose={() => {
            if (!pending) setOpen(false);
          }}
          title={INVOICE_REPEAT.modalTitle}
          description={INVOICE_REPEAT.modalDescription}
          width="30rem"
          footer={
            <>
              <Button variant="ghost" onClick={() => setOpen(false)} disabled={pending !== null}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="primary"
                onClick={() => void save()}
                disabled={pending !== null}
                isLoading={pending === "save"}
              >
                {pending === "save" ? INVOICE_REPEAT.saving : INVOICE_REPEAT.save}
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            <Select
              label={INVOICE_REPEAT.frequency}
              value={
                frequency === "weeks" && Number(intervalWeeks) === 2
                  ? INVOICE_REPEAT_EVERY_TWO_WEEKS
                  : frequency
              }
              options={[
                { value: INVOICE_REPEAT_EVERY_TWO_WEEKS, label: INVOICE_REPEAT.everyTwoWeeks },
                ...INVOICE_REPEAT_FREQUENCY_OPTIONS,
              ]}
              onChange={(value) => {
                if (value === INVOICE_REPEAT_EVERY_TWO_WEEKS) {
                  setFrequency("weeks");
                  setIntervalWeeks("2");
                  return;
                }
                if (isInvoiceRepeatFrequency(value)) setFrequency(value);
              }}
            />
            {frequency === "weeks" ? (
              <Input
                label={INVOICE_REPEAT.weeks}
                value={intervalWeeks}
                onChange={(event) => setIntervalWeeks(event.target.value)}
                inputMode="numeric"
                maxLength={2}
                hint={INVOICE_REPEAT.weeksHint}
              />
            ) : null}
            <DateInput
              label={INVOICE_REPEAT.firstDay}
              value={(firstDate || undefined) as ISODateString | undefined}
              onChange={(value) => setFirstDate(value ?? "")}
            />
            <Select
              label={INVOICE_REPEAT.mode}
              value={mode}
              options={INVOICE_REPEAT_MODE_OPTIONS}
              onChange={(value) => {
                if (isInvoiceRepeatMode(value)) setMode(value);
              }}
            />
            <Input
              label={INVOICE_REPEAT.endsAfter}
              value={endsAfter}
              onChange={(event) => setEndsAfter(event.target.value)}
              inputMode="numeric"
              maxLength={3}
              hint={INVOICE_REPEAT.endsAfterHint}
            />
            {showPreview ? (
              <p className="text-sm text-muted">
                {repeatRuleWords({
                  customerName: sourceCustomerName ?? "the customer",
                  totalCents: sourceTotalCents ?? 0,
                  currency: sourceCurrency ?? "USD",
                  frequency,
                  firstDate,
                  intervalWeeks: Number(intervalWeeks),
                })}
              </p>
            ) : null}
            {error ? (
              <p role="alert" className="text-xs text-danger">
                {error}
              </p>
            ) : null}
          </div>
        </Modal>
      ) : null}

      {canWrite ? (
        <ConfirmDialog
          open={stopRepeat !== null}
          title={INVOICE_REPEAT.stopTitle}
          description={INVOICE_REPEAT.stopDescription}
          confirmLabel={INVOICE_REPEAT.stopConfirm}
          onConfirm={async () => {
            if (stopRepeat) await changeState(stopRepeat, "stopped");
          }}
          onClose={() => setStopRepeat(null)}
        />
      ) : null}
    </Card>
  );
}
