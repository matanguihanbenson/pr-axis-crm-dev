"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { Select, Textarea } from "@/components/ui/Input";
import { useToast } from "@/components/shared/useToast";
import { importPaymentsAction, type ImportRowResult } from "@/app/(client)/payment-import/actions";
import {
  IMPORT_ROW_LIMIT,
} from "@/lib/contact-import";
import {
  PAYMENT_IMPORT,
  matchImportRows,
  readPaymentImport,
  type ImportInvoiceOption,
} from "@/lib/payment-import";
import { formatMoney } from "@/lib/utils/money";

export function PaymentImportForm({
  invoices,
  currency,
}: {
  invoices: ImportInvoiceOption[];
  currency: string;
}) {
  const toast = useToast();
  const router = useRouter();
  const [text, setText] = useState("");
  const [overrides, setOverrides] = useState<Map<number, string>>(new Map());
  const [failedRows, setFailedRows] = useState<ImportRowResult[]>([]);
  const [savedLines, setSavedLines] = useState<number[]>([]);
  const [isPending, startTransition] = useTransition();
  const fileInput = useRef<HTMLInputElement | null>(null);

  const read = useMemo(
    () => (text.trim() ? readPaymentImport(text, IMPORT_ROW_LIMIT) : null),
    [text],
  );
  const rows = useMemo(
    () => (read && read.ok ? matchImportRows(read.rows, invoices) : []),
    [read, invoices],
  );
  const chosen = rows
    .filter((row) => !row.problem)
    .map((row) => {
      const overridden = overrides.get(row.line);
      return { row, invoiceId: overridden === undefined ? row.invoiceId : overridden || null };
    })
    .filter((entry): entry is { row: (typeof rows)[number]; invoiceId: string } => Boolean(entry.invoiceId));

  const invoiceOptions = (rowLine: number) => {
    const row = rows.find((entry) => entry.line === rowLine);
    return [
      { value: "", label: PAYMENT_IMPORT.none },
      ...invoices.map((invoice) => ({
        value: invoice.id,
        label: `${invoice.number} · ${invoice.clientName ?? "No contact"} · ${formatMoney(invoice.owedCents / 100, invoice.currency)}${
          row?.amountCents !== null && row?.amountCents !== undefined && invoice.owedCents < row.amountCents
            ? " (owed is less than the deposit)"
            : ""
        }`,
      })),
    ];
  };

  const openFile = async (file: File | null) => {
    if (!file) return;
    const content = await file.text();
    setText(content);
    setOverrides(new Map());
    setFailedRows([]);
    setSavedLines([]);
  };

  const addPayments = () => {
    if (chosen.length === 0) return;
    const loading = toast.show({
      type: "loading",
      title: PAYMENT_IMPORT.adding,
      duration: 0,
    });
    startTransition(async () => {
      const result = await importPaymentsAction(
        chosen.map((entry) => ({
          line: entry.row.line,
          invoiceId: entry.invoiceId,
          amountCents: entry.row.amountCents!,
          paidOn: entry.row.day!,
          note: entry.row.reference,
        })),
      );
      if (loading) toast.dismiss(loading);
      if (!result.ok) {
        toast.error(PAYMENT_IMPORT.failed, result.error);
        return;
      }
      const saved = result.results.filter((row) => row.ok);
      const failed = result.results.filter((row) => !row.ok);
      setSavedLines(saved.map((row) => row.line));
      setFailedRows(failed);
      if (failed.length === 0) {
        toast.success(PAYMENT_IMPORT.saved(saved.length));
        setText("");
        setOverrides(new Map());
      } else if (saved.length > 0) {
        toast.warning(PAYMENT_IMPORT.partlySaved(saved.length, failed.length));
      } else {
        toast.error(PAYMENT_IMPORT.failed);
      }
      router.refresh();
    });
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardBody className="space-y-3">
          <p className="text-sm text-muted">{PAYMENT_IMPORT.needs}</p>
          <Textarea
            label={PAYMENT_IMPORT.pasteLabel}
            hint={PAYMENT_IMPORT.pasteHint}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setOverrides(new Map());
              setFailedRows([]);
              setSavedLines([]);
            }}
            rows={6}
          />
          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={fileInput}
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              onChange={(event) => {
                void openFile(event.target.files?.[0] ?? null);
                event.target.value = "";
              }}
            />
            <Button
              type="button"
              variant="secondary"
              onClick={() => fileInput.current?.click()}
            >
              <Upload className="size-4" aria-hidden />
              {PAYMENT_IMPORT.fileLabel}
            </Button>
          </div>
        </CardBody>
      </Card>

      {read && !read.ok ? (
        <p role="status" className="text-sm text-muted">
          {read.error}
        </p>
      ) : null}

      {read && read.ok && rows.length === 0 ? (
        <p role="status" className="text-sm text-muted">
          {PAYMENT_IMPORT.emptyFile}
        </p>
      ) : null}

      {rows.length > 0 ? (
        <Card>
          <CardBody className="space-y-3">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th scope="col" className="py-1 pr-2">
                    {PAYMENT_IMPORT.columns.row}
                  </th>
                  <th scope="col" className="py-1 pr-2">
                    {PAYMENT_IMPORT.columns.day}
                  </th>
                  <th scope="col" className="py-1 pr-2">
                    {PAYMENT_IMPORT.columns.who}
                  </th>
                  <th scope="col" className="py-1 pr-2">
                    {PAYMENT_IMPORT.columns.amount}
                  </th>
                  <th scope="col" className="py-1">
                    {PAYMENT_IMPORT.columns.invoice}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {rows.map((row) => (
                  <tr key={row.line} className="align-top">
                    <td className="py-2 pr-2 tabular-nums text-muted">{row.line}</td>
                    <td className="py-2 pr-2 tabular-nums text-ink">{row.day ?? "-"}</td>
                    <td className="py-2 pr-2 text-muted wrap-anywhere">{row.who || "-"}</td>
                    <td className="py-2 pr-2 tabular-nums text-ink">
                      {row.amountCents === null ? "-" : formatMoney(row.amountCents / 100, currency)}
                    </td>
                    <td className="py-2">
                      {row.problem ? (
                        <p className="text-xs text-warn">{row.problem}</p>
                      ) : (
                        <Select
                          label={PAYMENT_IMPORT.chooseInvoice}
                          isLabelHidden
                          size="sm"
                          options={invoiceOptions(row.line)}
                          value={
                            overrides.has(row.line)
                              ? (overrides.get(row.line) ?? "")
                              : (row.invoiceId ?? "")
                          }
                          onChange={(value) =>
                            setOverrides((current) => {
                              const next = new Map(current);
                              next.set(row.line, value);
                              return next;
                            })
                          }
                        />
                      )}
                      {savedLines.includes(row.line) ? (
                        <p className="mt-1 text-xs text-muted">Saved.</p>
                      ) : null}
                      {failedRows.find((entry) => entry.line === row.line) ? (
                        <p role="status" className="mt-1 text-xs text-warn">
                          {PAYMENT_IMPORT.rowFailed(row.line)}{" "}
                          {failedRows.find((entry) => entry.line === row.line)?.error}
                        </p>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex flex-wrap items-center gap-3">
              <Button type="button" onClick={addPayments} disabled={isPending || chosen.length === 0}>
                {isPending ? PAYMENT_IMPORT.adding : PAYMENT_IMPORT.add}
              </Button>
              <p className="text-xs text-muted">
                {chosen.length} of {rows.filter((row) => !row.problem).length} rows ready.
              </p>
            </div>
          </CardBody>
        </Card>
      ) : null}
    </div>
  );
}
