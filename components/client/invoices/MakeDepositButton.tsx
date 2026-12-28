"use client";

import { useState } from "react";
import { Banknote } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { useToast } from "@/components/shared/useToast";
import { makeDepositInvoiceFromQuoteAction } from "@/app/(client)/quotes/actions";
import {
  DEPOSIT_DEFAULT_PERCENT,
  DEPOSIT_PERCENTS,
  INVOICE_DEPOSIT,
  depositAmountText,
  depositCents,
  parseDepositAmount,
  type DepositPercent,
} from "@/lib/invoice-deposit";

/**
 * One small confirm makes one draft invoice for a share of an accepted quote.
 * The share is 30%, 50% or the full amount, or a typed amount. The quote itself
 * does not change, and the draft opens only after the server agrees.
 */
export function MakeDepositButton({
  quoteId,
  quoteNumber,
  totalCents,
  currency,
}: {
  quoteId: string;
  quoteNumber: string;
  totalCents: number;
  currency: string | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [percent, setPercent] = useState<DepositPercent | null>(DEPOSIT_DEFAULT_PERCENT);
  const [amount, setAmount] = useState(depositAmountText(depositCents(totalCents, DEPOSIT_DEFAULT_PERCENT)));

  function openDialog() {
    setError(null);
    setPercent(DEPOSIT_DEFAULT_PERCENT);
    setAmount(depositAmountText(depositCents(totalCents, DEPOSIT_DEFAULT_PERCENT)));
    setOpen(true);
  }

  function choose(next: DepositPercent) {
    setPercent(next);
    setAmount(depositAmountText(depositCents(totalCents, next)));
  }

  async function make() {
    setError(null);
    let amountCents: number | null = null;
    if (percent === null) {
      const parsed = parseDepositAmount(amount, totalCents, currency);
      if (!parsed.ok) {
        setError(parsed.error);
        return;
      }
      amountCents = parsed.cents;
    }

    setPending(true);
    const loadingId = toast.show({
      type: "loading",
      title: INVOICE_DEPOSIT.making,
      duration: null,
    });
    try {
      const result = await makeDepositInvoiceFromQuoteAction(quoteId, { percent, amountCents });
      if (result.error) {
        setError(result.error);
        toast.error("Not made", result.error);
        if (result.id) router.push(`/invoices/${result.id}`);
        return;
      }
      setOpen(false);
      toast.success(INVOICE_DEPOSIT.toast, INVOICE_DEPOSIT.detail);
      router.push(`/invoices/${result.id}`);
    } catch {
      setError(INVOICE_DEPOSIT.failed);
      toast.error("Not made", INVOICE_DEPOSIT.failed);
    } finally {
      if (loadingId) toast.dismiss(loadingId);
      setPending(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        className="min-h-11"
        icon={<Banknote className="size-4" aria-hidden />}
        disabled={pending}
        isLoading={pending}
        onClick={openDialog}
      >
        {INVOICE_DEPOSIT.press}
      </Button>

      <ConfirmDialog
        open={open}
        title={INVOICE_DEPOSIT.confirmTitle}
        description={INVOICE_DEPOSIT.confirm(quoteNumber)}
        confirmLabel={INVOICE_DEPOSIT.confirmPress}
        destructive={false}
        confirmDisabled={pending}
        onConfirm={make}
        onClose={() => {
          if (!pending) setOpen(false);
        }}
      >
        <div className="space-y-3">
          <fieldset className="space-y-1">
            <legend className="text-sm font-medium text-ink">{INVOICE_DEPOSIT.shareLegend}</legend>
            <div className="flex flex-wrap gap-2">
              {DEPOSIT_PERCENTS.map((value) => (
                <label
                  key={value}
                  className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-[4px] border border-hairline px-3 text-sm text-ink has-[:checked]:border-accent has-[:checked]:text-accent"
                >
                  <input
                    type="radio"
                    name="deposit-share"
                    value={value}
                    checked={percent === value}
                    onChange={() => choose(value)}
                    className="size-4 accent-accent"
                  />
                  {value === 30
                    ? INVOICE_DEPOSIT.percent30
                    : value === 50
                      ? INVOICE_DEPOSIT.percent50
                      : INVOICE_DEPOSIT.full}
                </label>
              ))}
            </div>
          </fieldset>
          <Input
            label={INVOICE_DEPOSIT.amountLabel(currency)}
            hint={INVOICE_DEPOSIT.amountHint}
            value={amount}
            inputMode="decimal"
            onChange={(event) => {
              setAmount(event.target.value);
              setPercent(null);
            }}
          />
          {error ? (
            <p role="alert" className="text-xs text-danger wrap-anywhere">
              {error}
            </p>
          ) : null}
        </div>
      </ConfirmDialog>
    </>
  );
}
