"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/shared/useToast";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import {
  setBillRepeatPausedAction,
  setExpenseRepeatStateAction,
} from "@/app/(client)/expenses/actions";
import type { BillRepeat } from "@/lib/db/expenses";
import { BILL_REPEAT, expenseRepeatDayWords } from "@/lib/expenses";
import { invoiceTotalWords } from "@/lib/invoice-words";

/** The bills that repeat, with the day each one adds its next bill. */
export function RepeatBillsCard({
  bills,
  today,
  canWrite,
}: {
  bills: BillRepeat[];
  today: string;
  canWrite: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [stopTarget, setStopTarget] = useState<BillRepeat | null>(null);

  async function setPaused(bill: BillRepeat, paused: boolean) {
    setBusy(bill.id);
    try {
      const result = await setBillRepeatPausedAction(bill.id, paused, today);
      if (result.error) {
        toast.error("Not saved", result.error);
        return;
      }
      if (paused) {
        toast.success(BILL_REPEAT.pausedToast, BILL_REPEAT.pausedDetail);
      } else {
        toast.success(
          BILL_REPEAT.resumedToast,
          BILL_REPEAT.resumedDetail(
            result.nextDate ? expenseRepeatDayWords(result.nextDate) : "",
          ),
        );
      }
      router.refresh();
    } catch {
      toast.error("Not saved", BILL_REPEAT.stateFailed);
    } finally {
      setBusy(null);
    }
  }

  async function stop(bill: BillRepeat) {
    setBusy(bill.id);
    try {
      const result = await setExpenseRepeatStateAction(bill.id, true);
      if (result.error) {
        toast.error("Not saved", result.error);
        return;
      }
      toast.success(BILL_REPEAT.stop, "This bill adds no more bills.");
      setStopTarget(null);
      router.refresh();
    } catch {
      toast.error("Not saved", BILL_REPEAT.stateFailed);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card>
      <CardHeader
        title={BILL_REPEAT.title}
        description={BILL_REPEAT.note}
        action={
          canWrite ? (
            <Button href="/expenses?repeat=monthly" size="sm" variant="secondary" className="min-h-11">
              {BILL_REPEAT.control}
            </Button>
          ) : null
        }
      />
      <CardBody className="border-t border-hairline">
        {bills.length === 0 ? (
          <p className="text-sm text-muted">{BILL_REPEAT.empty}</p>
        ) : (
          <ul className="divide-y divide-hairline">
            {bills.map((bill) => (
              <li key={bill.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <p className="min-w-0 text-sm text-ink wrap-anywhere">
                  <span className="font-medium">{bill.paidTo}</span>
                  <span className="text-muted">
                    {" "}
                    · {invoiceTotalWords(bill.amountCents, bill.currency)} ·{" "}
                    {bill.paused
                      ? BILL_REPEAT.paused
                      : BILL_REPEAT.nextOn(expenseRepeatDayWords(bill.nextDate))}
                  </span>
                </p>
                <div className="flex flex-wrap items-center gap-1">
                  {canWrite && !bill.paused ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="min-h-11"
                      isLoading={busy === bill.id}
                      disabled={busy !== null}
                      onClick={() => void setPaused(bill, true)}
                    >
                      {BILL_REPEAT.pause}
                    </Button>
                  ) : null}
                  {canWrite && bill.paused ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="min-h-11"
                      isLoading={busy === bill.id}
                      disabled={busy !== null}
                      onClick={() => void setPaused(bill, false)}
                    >
                      {BILL_REPEAT.resume}
                    </Button>
                  ) : null}
                  <Button
                    href={`/expenses?expense=${bill.id}`}
                    size="sm"
                    variant="ghost"
                    className="min-h-11"
                  >
                    {BILL_REPEAT.open}
                  </Button>
                  {canWrite ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="min-h-11"
                      disabled={busy !== null}
                      onClick={() => setStopTarget(bill)}
                    >
                      {BILL_REPEAT.stop}
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
      {canWrite ? (
        <ConfirmDialog
          open={stopTarget !== null}
          title={BILL_REPEAT.stop}
          description={
            stopTarget
              ? `The bill to ${stopTarget.paidTo} stays in your list. It adds no more bills.`
              : ""
          }
          confirmLabel={BILL_REPEAT.stop}
          onConfirm={async () => {
            if (stopTarget) await stop(stopTarget);
          }}
          onClose={() => setStopTarget(null)}
        />
      ) : null}
    </Card>
  );
}
