"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Timer } from "lucide-react";
import { Modal } from "@/components/shared/Modal";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Input";
import {
  addTrackedTimeAction,
  readInvoiceTimeRowsAction,
  type InvoiceTimeRowsResult,
} from "@/app/(client)/invoices/time-actions";
import {
  buildInvoiceTimeLines,
  INVOICE_TIME_COPY,
  linesTotalCents,
  minutesWords,
  timeRange,
  type LineMode,
  type TimeRangeKey,
} from "@/lib/invoice-time";
import { invoiceTotalWords } from "@/lib/invoice-words";

type Row = Extract<InvoiceTimeRowsResult, { ok: true }>["rows"][number];

const RANGE_OPTIONS = [
  { value: "this_week", label: INVOICE_TIME_COPY.ranges.this_week },
  { value: "last_week", label: INVOICE_TIME_COPY.ranges.last_week },
  { value: "this_month", label: INVOICE_TIME_COPY.ranges.this_month },
  { value: "custom", label: INVOICE_TIME_COPY.ranges.custom },
];

const MODE_OPTIONS = [
  { value: "project", label: INVOICE_TIME_COPY.modes.project },
  { value: "entry", label: INVOICE_TIME_COPY.modes.entry },
];

/**
 * Add tracked hours to a draft invoice. The dialog reads the logged entries of
 * the invoice's customer, builds the lines in the browser for the total, and
 * writes them in one server action. The list is reloaded after a save, so a row
 * added now reads as on a draft.
 */
export function InvoiceTrackedTime({
  invoiceId,
  currency,
  canWrite,
  today,
}: {
  invoiceId: string;
  currency: string | null;
  canWrite: boolean;
  today: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [range, setRange] = useState<TimeRangeKey>("this_week");
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [includeUsed, setIncludeUsed] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [mode, setMode] = useState<LineMode>("project");
  const [rate, setRate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [isPending, startTransition] = useTransition();

  const dates = timeRange(range, today, { from, to });
  const rateCents = Math.round(Number(rate.replace(/[^0-9.]/g, "")) * 100) || 0;

  const ticked = useMemo(
    () =>
      rows
        .filter((row) => picked.includes(row.id) && !row.onInvoice)
        .map((row) => ({
          id: row.id,
          minutes: row.minutes,
          spentOn: row.spentOn,
          note: row.note,
          projectId: row.projectId,
          projectName: row.projectName,
          taskTitle: row.taskTitle,
        })),
    [rows, picked],
  );

  const lines = buildInvoiceTimeLines(ticked, { mode, rateCents });
  const total = linesTotalCents(lines);

  async function load(next: {
    range?: TimeRangeKey;
    from?: string;
    to?: string;
    includeUsed?: boolean;
  }) {
    const nextRange = next.range ?? range;
    const nextFrom = next.from ?? from;
    const nextTo = next.to ?? to;
    const nextUsed = next.includeUsed ?? includeUsed;
    const window = timeRange(nextRange, today, { from: nextFrom, to: nextTo });
    setLoading(true);
    setError(null);
    const result = await readInvoiceTimeRowsAction({
      invoiceId,
      range: nextRange,
      from: window.from,
      to: window.to,
      includeUsed: nextUsed,
    });
    setLoading(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setRows(result.rows);
    setPicked((current) => current.filter((id) => !result.rows.find((row) => row.id === id)?.onInvoice));
  }

  function openDialog() {
    setOpen(true);
    setError(null);
    setPicked([]);
    void load({});
  }

  function toggle(id: string) {
    setPicked((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  }

  function save() {
    if (saving) return;
    if (rateCents <= 0) {
      setError(INVOICE_TIME_COPY.refusals.zeroRate);
      return;
    }
    if (lines.length === 0) {
      setError(INVOICE_TIME_COPY.refusals.noEntries);
      return;
    }
    const loadingId = toast.show({
      type: "loading",
      title: INVOICE_TIME_COPY.loading,
      duration: null,
    });
    setSaving(true);
    setError(null);
    startTransition(async () => {
      try {
        const result = await addTrackedTimeAction({
          invoiceId,
          mode,
          rateCents,
          entryIds: ticked.map((entry) => entry.id),
        });
        if (!result.ok) {
          setError(result.error);
          toast.error(INVOICE_TIME_COPY.notSavedTitle, result.error);
          return;
        }
        toast.success(INVOICE_TIME_COPY.saved);
        setPicked([]);
        setOpen(false);
        router.refresh();
      } finally {
        setSaving(false);
        if (loadingId) toast.dismiss(loadingId);
      }
    });
  }

  if (!canWrite) return null;

  return (
    <>
      <Button type="button" size="sm" variant="secondary" className="min-h-11 sm:min-h-0" onClick={openDialog}>
        <Timer className="size-4" aria-hidden />
        {INVOICE_TIME_COPY.press}
      </Button>

      <Modal
        open={open}
        onClose={() => (saving ? undefined : setOpen(false))}
        title={INVOICE_TIME_COPY.title}
        description={INVOICE_TIME_COPY.description}
        width="min(64rem, 96vw)"
        footer={
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-ink">
              <span className="font-medium">{INVOICE_TIME_COPY.total}: </span>
              <span className="tabular-nums">{invoiceTotalWords(total, currency)}</span>
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="ghost" className="min-h-11" onClick={() => setOpen(false)} disabled={saving}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="primary"
                className="min-h-11"
                onClick={save}
                disabled={saving || loading || lines.length === 0}
                isLoading={saving || isPending}
              >
                {INVOICE_TIME_COPY.add}
              </Button>
            </div>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label="Range"
              options={RANGE_OPTIONS}
              value={range}
              onChange={(value) => {
                const next = value as TimeRangeKey;
                setRange(next);
                void load({ range: next });
              }}
            />
            {range === "custom" ? (
              <div className="grid grid-cols-2 gap-2">
                <label className="min-w-0 space-y-1">
                  <span className="text-xs text-muted">Start</span>
                  <input
                    type="date"
                    value={from}
                    className="block min-h-11 w-full rounded-control border border-hairline bg-surface px-2 text-sm text-ink"
                    onChange={(event) => {
                      setFrom(event.target.value);
                      void load({ range: "custom", from: event.target.value });
                    }}
                  />
                </label>
                <label className="min-w-0 space-y-1">
                  <span className="text-xs text-muted">End</span>
                  <input
                    type="date"
                    value={to}
                    className="block min-h-11 w-full rounded-control border border-hairline bg-surface px-2 text-sm text-ink"
                    onChange={(event) => {
                      setTo(event.target.value);
                      void load({ range: "custom", to: event.target.value });
                    }}
                  />
                </label>
              </div>
            ) : (
              <p className="self-end text-xs tabular-nums text-muted">
                {dates.from} to {dates.to}
              </p>
            )}
          </div>

          <label className="flex min-h-11 items-center gap-2 text-sm text-ink">
            <input
              type="checkbox"
              className="size-4"
              checked={includeUsed}
              onChange={(event) => {
                setIncludeUsed(event.target.checked);
                void load({ includeUsed: event.target.checked });
              }}
            />
            {INVOICE_TIME_COPY.showUsed}
          </label>

          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}

          {loading ? (
            <p className="text-sm text-muted">Loading hours...</p>
          ) : rows.length === 0 ? (
            <p className="text-sm text-muted">
              {includeUsed ? INVOICE_TIME_COPY.emptyUsed : INVOICE_TIME_COPY.empty}
            </p>
          ) : (
            <div className="max-h-[22rem] overflow-auto rounded-control border border-hairline">
              <table className="w-full min-w-[46rem] border-collapse text-sm">
                <thead className="sticky top-0 bg-surface">
                  <tr className="text-xs text-muted">
                    <th scope="col" className="w-10 px-2 py-2 text-left font-medium">
                      <span className="sr-only">Pick</span>
                    </th>
                    <th scope="col" className="px-2 py-2 text-left font-medium">{INVOICE_TIME_COPY.columns.date}</th>
                    <th scope="col" className="px-2 py-2 text-left font-medium">{INVOICE_TIME_COPY.columns.project}</th>
                    <th scope="col" className="px-2 py-2 text-left font-medium">{INVOICE_TIME_COPY.columns.task}</th>
                    <th scope="col" className="px-2 py-2 text-left font-medium">{INVOICE_TIME_COPY.columns.person}</th>
                    <th scope="col" className="px-2 py-2 text-left font-medium">{INVOICE_TIME_COPY.columns.note}</th>
                    <th scope="col" className="px-2 py-2 text-right font-medium">{INVOICE_TIME_COPY.columns.duration}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {rows.map((row) => (
                    <tr key={row.id} className={row.onInvoice ? "text-muted opacity-60" : "text-ink"}>
                      <td className="px-2 py-2">
                        <input
                          type="checkbox"
                          className="size-4"
                          aria-label={`${row.projectName ?? "No project"} ${row.spentOn}`}
                          disabled={row.onInvoice}
                          checked={!row.onInvoice && picked.includes(row.id)}
                          onChange={() => toggle(row.id)}
                        />
                      </td>
                      <td className="px-2 py-2 tabular-nums">{row.spentOn}</td>
                      <td className="px-2 py-2 wrap-anywhere">{row.projectName ?? "No project"}</td>
                      <td className="px-2 py-2 wrap-anywhere">{row.taskTitle ?? "-"}</td>
                      <td className="px-2 py-2 wrap-anywhere">{row.personLabel}</td>
                      <td className="px-2 py-2 wrap-anywhere">
                        {row.onInvoice ? INVOICE_TIME_COPY.usedRow : (row.note ?? "-")}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">{minutesWords(row.minutes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 border-t border-hairline pt-3 sm:grid-cols-2">
            <Select
              label="Invoice lines"
              options={MODE_OPTIONS}
              value={mode}
              onChange={(value) => setMode(value as LineMode)}
            />
            <Input
              label={`${INVOICE_TIME_COPY.rate} (${currency ?? "USD"} per hour)`}
              value={rate}
              onChange={(event) => setRate(event.target.value)}
              inputMode="decimal"
              placeholder="0.00"
              hint="The amount is hours times this rate, rounded once per line."
            />
          </div>
        </div>
      </Modal>
    </>
  );
}
