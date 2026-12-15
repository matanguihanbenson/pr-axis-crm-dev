"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Select } from "@/components/ui/Input";
import { setInvoiceReminderModeAction } from "@/app/(client)/invoices/actions";
import {
  INVOICE_REMINDER,
  INVOICE_REMINDER_MODE_LABEL,
  INVOICE_REMINDER_MODE_OPTIONS,
  isInvoiceReminderMode,
  type InvoiceReminderMode,
} from "@/lib/invoice-reminders";

export function InvoiceReminderSetting({
  mode,
  canWrite,
  lateCount = 0,
}: {
  mode: InvoiceReminderMode;
  canWrite: boolean;
  lateCount?: number;
}) {
  const router = useRouter();
  const toast = useToast();
  const [selected, setSelected] = useState<InvoiceReminderMode>(mode);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setError(null);
    setPending(true);
    try {
      const result = await setInvoiceReminderModeAction(selected);
      if (result.error) {
        setError(result.error);
        toast.error("Not saved", result.error);
        return;
      }
      toast.success(INVOICE_REMINDER.saved, INVOICE_REMINDER.savedDetail);
      router.refresh();
    } catch {
      const message = INVOICE_REMINDER.settingFailed;
      setError(message);
      toast.error("Not saved", message);
    } finally {
      setPending(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title={INVOICE_REMINDER.settingTitle}
        description={INVOICE_REMINDER.settingDescription}
      />
      <CardBody className="space-y-3 border-t border-hairline">
        {canWrite ? (
          <>
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-64 flex-1">
                <Select
                  label={INVOICE_REMINDER.settingLabel}
                  value={selected}
                  options={INVOICE_REMINDER_MODE_OPTIONS}
                  onChange={(value) => {
                    if (isInvoiceReminderMode(value)) setSelected(value);
                  }}
                />
              </div>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                className="min-h-11 sm:min-h-0"
                disabled={pending || selected === mode}
                isLoading={pending}
                onClick={() => void save()}
              >
                {pending ? INVOICE_REMINDER.saving : INVOICE_REMINDER.save}
              </Button>
            </div>
            {selected === "remind" && lateCount > 0 ? (
              <p className="text-xs text-muted">{INVOICE_REMINDER.remindLine(lateCount)}</p>
            ) : null}
          </>
        ) : (
          <p className="text-sm text-muted">{INVOICE_REMINDER_MODE_LABEL[mode]}</p>
        )}
        {error ? (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        ) : null}
      </CardBody>
    </Card>
  );
}
