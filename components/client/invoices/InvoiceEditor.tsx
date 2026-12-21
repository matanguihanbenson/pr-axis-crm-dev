"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { DateInput } from "@astryxdesign/core/DateInput";
import type { ISODateString } from "@astryxdesign/core/Calendar";
import { LineItemsFields, newDraftLine, type DraftLine } from "@/components/shared/LineItemsFields";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Textarea } from "@/components/ui/Input";
import { updateInvoiceDraftAction } from "@/app/(client)/invoices/edit-actions";
import { invoiceDraftCheck, INVOICE_EDIT, invoiceDraftTotalCents } from "@/lib/invoice-edit";
import { parsePriceToCents } from "@/lib/services-words";
import { quoteTotalWords } from "@/lib/quotes-words";

export type InvoiceEditorDraft = {
  id: string;
  number: string;
  note: string | null;
  issueDate: string;
  dueDate: string;
  updatedAt: string;
  lines: Array<{ id: string; description: string; quantity: number; unitPriceCents: number }>;
};

function toDraftLines(lines: InvoiceEditorDraft["lines"]): DraftLine[] {
  if (lines.length === 0) return [newDraftLine(1)];
  return lines.map((line, index) => ({
    key: index + 1,
    description: line.description,
    quantity: String(line.quantity),
    price: (line.unitPriceCents / 100).toFixed(2),
  }));
}

/**
 * Edit a draft invoice. The lines, the note and the dates follow the same rows
 * as the quote form. The total is worked out from the lines and is never typed;
 * on a failed save the form goes back to the saved draft and says why.
 */
export function InvoiceEditor({
  draft,
  currency,
}: {
  draft: InvoiceEditorDraft;
  currency: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [note, setNote] = useState(draft.note ?? "");
  const [issueDate, setIssueDate] = useState<string | null>(draft.issueDate);
  const [dueDate, setDueDate] = useState<string | null>(draft.dueDate);
  const [lines, setLines] = useState<DraftLine[]>(() => toDraftLines(draft.lines));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsed = lines.map((line) => {
    const quantity = Number(line.quantity);
    const cents = parsePriceToCents(line.price);
    return {
      description: line.description.trim(),
      quantity: Number.isFinite(quantity) && quantity > 0 ? quantity : 0,
      unitPriceCents: cents ?? 0,
      priceOk: cents !== null,
    };
  });
  const totalCents = invoiceDraftTotalCents(parsed);

  function rollback() {
    setNote(draft.note ?? "");
    setIssueDate(draft.issueDate);
    setDueDate(draft.dueDate);
    setLines(toDraftLines(draft.lines));
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const kept = parsed.filter((line) => line.description.length > 0);
    const check = invoiceDraftCheck({
      note: note.trim() ? note : null,
      issueDate: issueDate ?? "",
      dueDate: dueDate ?? "",
      lines: kept,
    });
    if (check) {
      setError(check);
      return;
    }

    setPending(true);
    const loadingId = toast.show({
      type: "loading",
      title: INVOICE_EDIT.saving,
      duration: null,
    });
    try {
      const result = await updateInvoiceDraftAction(
        draft.id,
        {
          note: note.trim() ? note : null,
          issueDate,
          dueDate,
          lines: kept.map((line) => ({
            description: line.description,
            quantity: line.quantity,
            unitPriceCents: line.unitPriceCents,
          })),
        },
        draft.updatedAt,
      );
      if (result.error) {
        setError(result.error);
        rollback();
        toast.error(INVOICE_EDIT.notSavedTitle, result.error);
        return;
      }
      toast.success(INVOICE_EDIT.saved);
      router.push(`/invoices/${draft.id}`);
      router.refresh();
    } catch {
      setError(INVOICE_EDIT.refusals.notSaved);
      rollback();
      toast.error(INVOICE_EDIT.notSavedTitle, INVOICE_EDIT.refusals.notSaved);
    } finally {
      if (loadingId) toast.dismiss(loadingId);
      setPending(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <Card>
        <CardHeader title={INVOICE_EDIT.title} description={INVOICE_EDIT.description} />
        <CardBody className="grid gap-4 border-t border-hairline sm:grid-cols-2">
          <DateInput
            label={INVOICE_EDIT.issueLabel}
            value={(issueDate ?? undefined) as ISODateString | undefined}
            onChange={(value) => setIssueDate(value ?? null)}
          />
          <DateInput
            label={INVOICE_EDIT.dueLabel}
            value={(dueDate ?? undefined) as ISODateString | undefined}
            onChange={(value) => setDueDate(value ?? null)}
          />
          <div className="sm:col-span-2">
            <Textarea
              label={INVOICE_EDIT.noteLabel}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="What the client reads on the invoice"
              maxLength={2000}
              hint={INVOICE_EDIT.noteHint}
            />
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title={INVOICE_EDIT.linesTitle}
          description={INVOICE_EDIT.linesDescription}
          action={
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setLines((current) => [...current, newDraftLine(Date.now())])}
            >
              {INVOICE_EDIT.addLine}
            </Button>
          }
        />
        <CardBody className="space-y-4 border-t border-hairline">
          <LineItemsFields lines={lines} currency={currency} onChange={setLines} />

          <p className="border-t border-hairline pt-3 text-base font-semibold text-ink">
            Total {quoteTotalWords(totalCents, currency)}
          </p>

          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" variant="primary" className="min-h-11" disabled={pending}>
              {pending ? "Saving" : INVOICE_EDIT.save}
            </Button>
            <Button type="button" variant="ghost" className="min-h-11" href={`/invoices/${draft.id}`}>
              {INVOICE_EDIT.back}
            </Button>
          </div>
          <p className="text-xs text-muted">
            Removing a line gives its tracked hours back to unused, so they can be added again at the right rate.
          </p>
        </CardBody>
      </Card>
    </form>
  );
}
