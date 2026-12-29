"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { DateInput } from "@astryxdesign/core/DateInput";
import type { ISODateString } from "@astryxdesign/core/Calendar";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { DownloadCsvButton } from "@/components/client/DownloadCsvButton";
import { Modal } from "@/components/shared/Modal";
import { Pagination } from "@/components/shared/Pagination";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Input, Select, Textarea } from "@/components/ui/Input";
import {
  addExpenseAction,
  deleteExpenseAction,
  editExpenseAction,
  expenseReceiptLinkAction,
  setExpenseRepeatStateAction,
} from "@/app/(client)/expenses/actions";
import type { Expense } from "@/lib/db/expenses";
import {
  EXPENSE,
  EXPENSE_CATEGORY_LABEL,
  EXPENSE_CATEGORY_OPTIONS,
  BILL_REPEAT,
  EXPENSE_REPEAT,
  EXPENSE_REPEAT_RULES,
  expenseRepeatDayWords,
  expenseRepeatLine,
  expenseRepeatNextDate,
  isExpenseCategory,
  isExpenseRepeatRule,
  type ExpenseCategory,
  type ExpenseRepeatRule,
} from "@/lib/expenses";
import { expenseListHref, type ExpenseStripFilter } from "@/lib/expense-list";
import { INVOICE_FILE_ACCEPT, INVOICE_FILE } from "@/lib/invoice-files";
import { invoiceMoneyWords } from "@/lib/invoice-words";
import { formatDate } from "@/lib/utils/format";

type Choice = { id: string; label: string };

const NO_VALUE = "";

export function ExpensesPanel({
  canWrite,
  rows,
  total,
  page,
  pages,
  currency,
  today,
  summary,
  filter = null,
  emptyLine,
  projects,
  contacts,
  projectsTotal,
  contactsTotal,
  totalsLine,
  initialExpense = null,
  initialRepeat = false,
}: {
  canWrite: boolean;
  rows: Expense[];
  total: number;
  page: number;
  pages: number;
  currency: string;
  today: string;
  summary: {
    top: Array<{ category: ExpenseCategory; totalCents: number }>;
  };
  filter?: ExpenseStripFilter | null;
  emptyLine?: string;
  projects: Choice[];
  contacts: Choice[];
  projectsTotal: number;
  contactsTotal: number;
  totalsLine: string;
  initialExpense?: Expense | null;
  /** The card's `Repeat this bill` press opens the form on a monthly rule. */
  initialRepeat?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(Boolean(initialExpense) || initialRepeat);
  const [editing, setEditing] = useState<Expense | null>(initialExpense);
  const [spentOn, setSpentOn] = useState(initialExpense?.spentOn ?? today);
  const [paidTo, setPaidTo] = useState(initialExpense?.paidTo ?? "");
  const [amount, setAmount] = useState(
    initialExpense ? (initialExpense.amountCents / 100).toFixed(2) : "",
  );
  const [currencyCode, setCurrencyCode] = useState(initialExpense?.currency ?? currency);
  const [category, setCategory] = useState<ExpenseCategory>(initialExpense?.category ?? "software");
  const [projectId, setProjectId] = useState(initialExpense?.projectId ?? NO_VALUE);
  const [contactId, setContactId] = useState(initialExpense?.contactId ?? NO_VALUE);
  const [note, setNote] = useState(initialExpense?.note ?? "");
  const [repeatRule, setRepeatRule] = useState<ExpenseRepeatRule>(
    initialExpense
      ? initialExpense.repeatSourceId
        ? "none"
        : initialExpense.repeatRule
      : initialRepeat
        ? "monthly"
        : "none",
  );
  const [repeatDay, setRepeatDay] = useState<number>(
    initialExpense
      ? Number((initialExpense.repeatAnchor ?? initialExpense.spentOn).slice(8, 10))
      : Number(today.slice(8, 10)),
  );
  const [repeatBusy, setRepeatBusy] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<File | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = useState<Expense | null>(null);
  const [stopTarget, setStopTarget] = useState<Expense | null>(null);
  const [hidden, setHidden] = useState<string[]>([]);
  const [receiptGone, setReceiptGone] = useState<string[]>([]);
  const [receiptBusy, setReceiptBusy] = useState<string | null>(null);

  async function receiptLink(expense: Expense): Promise<{ url: string; fileName: string } | null> {
    setReceiptBusy(expense.id);
    try {
      const result = await expenseReceiptLinkAction(expense.id);
      if ("error" in result) {
        setReceiptGone((current) => [...current, expense.id]);
        toast.error(EXPENSE.receiptOpen, result.error);
        return null;
      }
      setReceiptGone((current) => current.filter((id) => id !== expense.id));
      return result;
    } catch {
      toast.error(EXPENSE.receiptOpen, EXPENSE.receiptLinkFailed);
      return null;
    } finally {
      setReceiptBusy(null);
    }
  }

  async function openReceipt(expense: Expense) {
    const link = await receiptLink(expense);
    if (link) window.open(link.url, "_blank", "noopener,noreferrer");
  }

  async function downloadReceipt(expense: Expense) {
    const link = await receiptLink(expense);
    if (!link) return;
    try {
      const response = await fetch(link.url, { cache: "no-store" });
      if (!response.ok) throw new Error("gone");
      const blob = await response.blob();
      const href = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = href;
      anchor.download = link.fileName;
      anchor.click();
      URL.revokeObjectURL(href);
    } catch {
      setReceiptGone((current) => [...current, expense.id]);
      toast.error(EXPENSE.receiptDownload, EXPENSE.receiptGone);
    }
  }

  function openAdd() {
    setEditing(null);
    setSpentOn(today);
    setPaidTo("");
    setAmount("");
    setCurrencyCode(currency);
    setCategory("software");
    setProjectId(NO_VALUE);
    setContactId(NO_VALUE);
    setNote("");
    setRepeatRule("none");
    setRepeatDay(Number(today.slice(8, 10)));
    setReceipt(null);
    setError(null);
    setOpen(true);
  }

  function openEdit(expense: Expense) {
    setEditing(expense);
    setSpentOn(expense.spentOn);
    setPaidTo(expense.paidTo);
    setAmount((expense.amountCents / 100).toFixed(2));
    setCurrencyCode(expense.currency);
    setCategory(expense.category);
    setProjectId(expense.projectId ?? NO_VALUE);
    setContactId(expense.contactId ?? NO_VALUE);
    setNote(expense.note ?? "");
    // A copy belongs to the repeat job, so it never carries a rule.
    setRepeatRule(expense.repeatSourceId ? "none" : expense.repeatRule);
    setRepeatDay(Number((expense.repeatAnchor ?? expense.spentOn).slice(8, 10)));
    setReceipt(null);
    setError(null);
    setOpen(true);
  }

  async function save() {
    setError(null);
    setPending("save");
    const input = {
      spentOn,
      paidTo,
      amount,
      currency: currencyCode,
      category,
      projectId: projectId === NO_VALUE ? null : projectId,
      contactId: contactId === NO_VALUE ? null : contactId,
      note,
      repeatRule,
      repeatDay,
      receipt,
    };
    try {
      const result = editing
        ? await editExpenseAction(editing.id, input)
        : await addExpenseAction(input);
      if (result.error) {
        setError(result.error);
        toast.error("Not saved", result.error);
        return;
      }
      if (result.receiptFailed) {
        // The expense is saved. Only the receipt file failed, and we say so.
        toast.success(editing ? EXPENSE.updated : EXPENSE.added, EXPENSE.savedNoReceipt);
      } else {
        toast.success(
          editing ? EXPENSE.updated : EXPENSE.added,
          editing ? EXPENSE.updatedDetail : EXPENSE.addedDetail,
        );
      }
      setOpen(false);
      router.refresh();
    } catch {
      setError(EXPENSE.failed);
      toast.error("Not saved", EXPENSE.failed);
    } finally {
      setPending(null);
    }
  }

  async function toggleRepeat(expense: Expense) {
    const nextStopped = expense.repeatStoppedAt === null;
    setRepeatBusy(expense.id);
    try {
      const result = await setExpenseRepeatStateAction(expense.id, nextStopped);
      if (result.error) {
        toast.error("Not saved", result.error);
        return;
      }
      if (nextStopped) {
        toast.success(EXPENSE_REPEAT.stoppedToast, EXPENSE_REPEAT.stoppedDetail);
      } else {
        toast.success(
          EXPENSE_REPEAT.restartedToast,
          EXPENSE_REPEAT.restartedDetail(
            result.nextDate ? expenseRepeatDayWords(result.nextDate) : "",
          ),
        );
      }
      router.refresh();
    } catch {
      toast.error("Not saved", EXPENSE_REPEAT.stateFailed);
    } finally {
      setRepeatBusy(null);
    }
  }

  async function remove(expense: Expense) {
    setHidden((current) => [...current, expense.id]);
    setPending(`remove:${expense.id}`);
    try {
      const result = await deleteExpenseAction(expense.id);
      if (result.error) {
        setHidden((current) => current.filter((id) => id !== expense.id));
        toast.error("Not deleted", result.error);
        return;
      }
      toast.success(EXPENSE.removed, EXPENSE.removedDetail);
      setRemoveTarget(null);
      router.refresh();
    } catch {
      setHidden((current) => current.filter((id) => id !== expense.id));
      toast.error("Not deleted", EXPENSE.removeFailed);
    } finally {
      setPending(null);
    }
  }

  const visible = rows.filter((row) => !hidden.includes(row.id));

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title={EXPENSE.topCategories} description={EXPENSE.title} />
        <CardBody className="border-t border-hairline pt-4">
          {summary.top.length === 0 ? (
            <p className="text-sm text-muted">{EXPENSE.noTopCategories}</p>
          ) : (
            <ul className="space-y-1">
              {summary.top.map((row) => (
                <li key={row.category} className="flex flex-wrap justify-between gap-2 text-sm">
                  <span className="min-w-0 wrap-anywhere text-muted">
                    {EXPENSE_CATEGORY_LABEL[row.category]}
                  </span>
                  <span className="tabular-nums text-ink">
                    {invoiceMoneyWords(row.totalCents, currency)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title={EXPENSE.title}
          description={`${total === 1 ? "1 expense" : `${total} expenses`} · ${EXPENSE.totalLine(totalsLine)}`}
          action={
            <div className="flex flex-wrap items-center gap-1">
              <DownloadCsvButton kind="expenses" params={{ filter: filter ?? undefined }} />
              {canWrite ? (
                <Button type="button" size="sm" variant="secondary" className="min-h-11" onClick={openAdd}>
                  {EXPENSE.add}
                </Button>
              ) : null}
            </div>
          }
        />
        <CardBody flush className="border-t border-hairline">
          {visible.length === 0 ? (
            <p className="p-4 text-sm text-muted">{emptyLine ?? EXPENSE.empty}</p>
          ) : (
            <ul className="divide-y divide-hairline">
              {visible.map((expense) => (
                <li key={expense.id} className="space-y-2 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm font-medium text-ink wrap-anywhere">{expense.paidTo}</p>
                      <p className="text-xs tabular-nums text-muted">
                        {formatDate(expense.spentOn, "UTC")} · {EXPENSE_CATEGORY_LABEL[expense.category]}
                      </p>
                      {expense.projectName || expense.contactName ? (
                        <p className="text-xs text-muted wrap-anywhere">
                          {[expense.projectName, expense.contactName].filter(Boolean).join(" · ")}
                        </p>
                      ) : null}
                      {expense.note ? (
                        <p className="text-xs text-muted wrap-anywhere">{expense.note}</p>
                      ) : null}
                      {expense.repeatSourceId ? (
                        <p className="text-xs text-muted">{EXPENSE_REPEAT.fromRepeat}</p>
                      ) : null}
                      {expense.repeatSourceId && !expense.receiptName ? (
                        <p className="text-xs text-muted">{EXPENSE.copyNoReceipt}</p>
                      ) : null}
                      {expense.repeatRule !== "none" ? (
                        <div className="flex flex-wrap items-center gap-x-2">
                          <p className="text-xs tabular-nums text-muted">
                            {expenseRepeatLine(
                              expense.repeatRule,
                              expense.repeatStoppedAt
                                ? null
                                : expenseRepeatNextDate(
                                    expense.repeatAnchor ?? expense.spentOn,
                                    expense.repeatRule,
                                    expense.repeatIndex,
                                  ),
                              expense.repeatStoppedAt !== null,
                            )}
                          </p>
                          {canWrite ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="min-h-11 sm:min-h-0"
                              isLoading={repeatBusy === expense.id}
                              disabled={pending !== null || repeatBusy !== null}
                              onClick={() => {
                                if (expense.repeatStoppedAt) {
                                  void toggleRepeat(expense);
                                  return;
                                }
                                setStopTarget(expense);
                              }}
                            >
                              {expense.repeatStoppedAt ? EXPENSE_REPEAT.restart : EXPENSE_REPEAT.stop}
                            </Button>
                          ) : null}
                        </div>
                      ) : null}
                      {expense.receiptName ? (
                        receiptGone.includes(expense.id) ? (
                          <p className="text-xs text-muted">{EXPENSE.receiptGone}</p>
                        ) : canWrite ? (
                          <div className="flex flex-wrap items-center gap-1">
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="min-h-11 sm:min-h-0"
                              isLoading={receiptBusy === expense.id}
                              onClick={() => void openReceipt(expense)}
                            >
                              {EXPENSE.receiptOpen}
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="min-h-11 sm:min-h-0"
                              disabled={receiptBusy !== null}
                              onClick={() => void downloadReceipt(expense)}
                            >
                              {EXPENSE.receiptDownload}
                            </Button>
                          </div>
                        ) : (
                          <p className="text-xs text-muted wrap-anywhere">{expense.receiptName}</p>
                        )
                      ) : null}
                    </div>
                    <p className="text-sm font-medium tabular-nums text-ink wrap-anywhere">
                      {invoiceMoneyWords(expense.amountCents, expense.currency)}
                    </p>
                  </div>
                  {canWrite ? (
                    <div className="flex flex-wrap items-center gap-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        className="min-h-11 sm:min-h-0"
                        disabled={pending !== null}
                        onClick={() => openEdit(expense)}
                      >
                        {EXPENSE.edit}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="min-h-11 sm:min-h-0"
                        disabled={pending !== null}
                        onClick={() => setRemoveTarget(expense)}
                      >
                        {EXPENSE.remove}
                      </Button>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </CardBody>
        {pages > 1 ? (
          <footer className="flex justify-center border-t border-hairline py-3 text-xs">
            <Pagination page={page} pages={pages} href={(index) => expenseListHref({ filter, page: index })} />
          </footer>
        ) : null}
      </Card>

      <Modal
        open={open}
        onClose={() => {
          if (!pending) setOpen(false);
        }}
        title={editing ? EXPENSE.editModalTitle : EXPENSE.modalTitle}
        description={EXPENSE.modalBody}
        width="32rem"
        footer={
          canWrite ? (
            <>
              <Button variant="ghost" onClick={() => setOpen(false)} disabled={pending !== null}>
                {EXPENSE.cancel}
              </Button>
              <Button
                type="button"
                variant="primary"
                isLoading={pending === "save"}
                disabled={pending !== null}
                onClick={() => void save()}
              >
                {pending === "save" ? EXPENSE.saving : EXPENSE.save}
              </Button>
            </>
          ) : (
            <Button variant="ghost" onClick={() => setOpen(false)}>
              {EXPENSE.cancel}
            </Button>
          )
        }
      >
        <div className="space-y-4">
          <DateInput
            label={EXPENSE.date}
            value={(spentOn || undefined) as ISODateString | undefined}
            onChange={(value) => setSpentOn(value ?? "")}
          />
          <Input
            label={EXPENSE.paidTo}
            value={paidTo}
            maxLength={160}
            onChange={(event) => setPaidTo(event.target.value)}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label={EXPENSE.amount}
              value={amount}
              inputMode="decimal"
              maxLength={40}
              onChange={(event) => setAmount(event.target.value)}
            />
            <Input
              label={EXPENSE.currency}
              value={currencyCode}
              maxLength={3}
              onChange={(event) => setCurrencyCode(event.target.value.toUpperCase())}
            />
          </div>
          <Select
            label={EXPENSE.category}
            value={category}
            options={EXPENSE_CATEGORY_OPTIONS}
            onChange={(value) => {
              if (isExpenseCategory(value)) setCategory(value);
            }}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              label={EXPENSE.project}
              value={projectId || NO_VALUE}
              options={[{ value: NO_VALUE, label: EXPENSE.noProject }, ...projects.map((row) => ({ value: row.id, label: row.label }))]}
              onChange={setProjectId}
            />
            <Select
              label={EXPENSE.contact}
              value={contactId || NO_VALUE}
              options={[{ value: NO_VALUE, label: EXPENSE.noContact }, ...contacts.map((row) => ({ value: row.id, label: row.label }))]}
              onChange={setContactId}
            />
          </div>
          {projectsTotal > projects.length ? (
            <p className="text-xs text-muted">{EXPENSE.projectsCut(projectsTotal)}</p>
          ) : null}
          {contactsTotal > contacts.length ? (
            <p className="text-xs text-muted">{EXPENSE.contactsCut(contactsTotal)}</p>
          ) : null}
          <Textarea
            label={EXPENSE.note}
            value={note}
            maxLength={1000}
            onChange={(event) => setNote(event.target.value)}
          />
          {editing?.repeatSourceId ? (
            <p className="text-xs text-muted">{EXPENSE_REPEAT.fromRepeat}</p>
          ) : (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium text-ink">{BILL_REPEAT.control}</legend>
              <div className="flex flex-wrap gap-2">
                {[
                  { value: "none" as const, label: EXPENSE_REPEAT_RULES[0].label },
                  { value: "monthly" as const, label: BILL_REPEAT.monthly },
                  { value: "quarterly" as const, label: BILL_REPEAT.quarterly },
                  { value: "yearly" as const, label: BILL_REPEAT.yearly },
                ].map((choice) => (
                  <label
                    key={choice.value}
                    className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-control border px-3 text-sm ${
                      repeatRule === choice.value
                        ? "border-accent bg-surface text-ink"
                        : "border-hairline text-muted"
                    }`}
                  >
                    <input
                      type="radio"
                      name="expense-repeat"
                      value={choice.value}
                      checked={repeatRule === choice.value}
                      onChange={() => setRepeatRule(choice.value)}
                      className="size-4 accent-accent"
                    />
                    {choice.label}
                  </label>
                ))}
              </div>
              {repeatRule !== "none" ? (
                <Input
                  label={BILL_REPEAT.day}
                  value={String(repeatDay)}
                  inputMode="numeric"
                  maxLength={2}
                  onChange={(event) => {
                    const day = Number(event.target.value.replace(/[^0-9]/g, ""));
                    setRepeatDay(Number.isFinite(day) && day >= 1 && day <= 31 ? day : 1);
                  }}
                />
              ) : null}
              <p className="text-xs text-muted">{BILL_REPEAT.note}</p>
            </fieldset>
          )}
          <div className="space-y-1">
            <label className="text-sm font-medium text-ink" htmlFor="expense-receipt">
              {EXPENSE.receipt}
            </label>
            <input
              id="expense-receipt"
              type="file"
              accept={INVOICE_FILE_ACCEPT}
              className="min-h-11 w-full text-sm text-muted"
              onChange={(event) => setReceipt(event.target.files?.[0] ?? null)}
            />
            <p className="text-xs text-muted">{EXPENSE.receiptHint}</p>
            {editing?.receiptName ? (
              <p className="text-xs text-muted">{editing.receiptName}</p>
            ) : null}
          </div>
          {error ? (
            <p role="alert" className="text-xs text-danger">
              {error}
            </p>
          ) : null}
        </div>
      </Modal>

      {canWrite ? (
        <ConfirmDialog
          open={stopTarget !== null}
          title={EXPENSE_REPEAT.stopTitle}
          description={
            stopTarget
              ? EXPENSE_REPEAT.stopDescription(stopTarget.paidTo)
              : ""
          }
          confirmLabel={EXPENSE_REPEAT.stop}
          onConfirm={async () => {
            if (stopTarget) await toggleRepeat(stopTarget);
          }}
          onClose={() => setStopTarget(null)}
        />
      ) : null}

      {canWrite ? (
        <ConfirmDialog
          open={removeTarget !== null}
          title={EXPENSE.removeTitle}
          description={
            removeTarget
              ? EXPENSE.removeDescription(
                  removeTarget.paidTo,
                  invoiceMoneyWords(removeTarget.amountCents, removeTarget.currency),
                )
              : ""
          }
          confirmLabel={EXPENSE.removeConfirm}
          destructive
          onConfirm={async () => {
            if (removeTarget) await remove(removeTarget);
          }}
          onClose={() => setRemoveTarget(null)}
        />
      ) : null}
    </div>
  );
}
