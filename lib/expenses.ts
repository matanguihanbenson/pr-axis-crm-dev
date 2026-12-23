/** Copy, categories and the summary maths for the Expenses page. */

export const EXPENSE_CATEGORIES = [
  "software",
  "hosting",
  "ads",
  "subcontractor",
  "stock",
  "hardware",
  "office",
  "travel",
  "other",
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const EXPENSE_CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  software: "Software and tools",
  hosting: "Hosting and domains",
  ads: "Ads",
  subcontractor: "Subcontractor",
  stock: "Stock images and fonts",
  hardware: "Hardware",
  office: "Office",
  travel: "Travel",
  other: "Other",
};

export const EXPENSE_CATEGORY_OPTIONS = EXPENSE_CATEGORIES.map((value) => ({
  value,
  label: EXPENSE_CATEGORY_LABEL[value],
}));

export function isExpenseCategory(value: string): value is ExpenseCategory {
  return (EXPENSE_CATEGORIES as readonly string[]).includes(value);
}

export const EXPENSE_PAGE_SIZE = 25;

/** The longest project or customer list the expense form loads at once. */
export const EXPENSE_PICKER_LIMIT = 200;

export const EXPENSE = {
  title: "Expenses",
  description: "What you paid out, so every job shows what it really earned.",
  add: "Add an expense",
  modalTitle: "Add an expense",
  editModalTitle: "Edit this expense",
  modalBody: "Money is counted in whole cents, in the currency you pick.",
  date: "Date paid",
  paidTo: "Paid to",
  amount: "Amount",
  currency: "Currency",
  category: "Category",
  project: "Project (optional)",
  contact: "Customer (optional)",
  note: "Note (optional)",
  receipt: "Receipt (optional)",
  receiptHint: "PDF, PNG, JPEG or CSV up to 10 MB.",
  noProject: "No project",
  noContact: "No customer",
  save: "Save expense",
  saving: "Saving",
  cancel: "Cancel",
  added: "Expense saved",
  addedDetail: "The amount is in your list and your totals.",
  updated: "Expense changed",
  updatedDetail: "The list and the totals show the new amount.",
  removed: "Expense deleted",
  removedDetail: "The amount is gone from your totals.",
  failed: "The expense was not saved. Try again.",
  removeFailed: "The expense was not deleted. Try again.",
  notFound: "That expense is not in this business.",
  badDate: "Choose the day you paid.",
  badPaidTo: "Say who you paid.",
  badAmount: "The amount must be above zero.",
  badCurrency: "Pick a currency.",
  badCategory: "Pick a category.",
  badNote: "The note must be 1000 characters or fewer.",
  notWritable: "Only the owner can change money in this business.",
  empty: "No expenses yet. Add the first one to see what a job really earned.",
  emptyFiltered: "No expense matches this page.",
  columns: {
    date: "Date",
    paidTo: "Paid to",
    category: "Category",
    belongs: "Project or customer",
    amount: "Amount",
    actions: "Actions",
  },
  edit: "Edit",
  remove: "Delete",
  removeTitle: "Delete this expense?",
  removeConfirm: "Delete expense",
  removeDescription: (paidTo: string, amountWords: string) =>
    `This removes ${amountWords} paid to ${paidTo} from your totals.`,
  receiptMissing: "The receipt file is not available.",
  thisMonth: "This month",
  lastMonth: "Last month",
  topCategories: "Top categories this month",
  noTopCategories: "No expense this month yet.",
  totalLine: (words: string) => `Total: ${words}`,
  exportPress: "Export",
  exportDetail: "Every expense in the list, as a spreadsheet file.",
  receiptOpen: "Open receipt",
  receiptDownload: "Download",
  receiptGone: "The receipt file is gone from storage. Add it again on this expense.",
  receiptLinkFailed: "The receipt link could not be made. Try again.",
  repeatMonthly: "Repeat every month",
  repeatHint: "The daily job makes next month's expense with the same details, on the same day. A receipt is not copied.",
  repeatsMonthly: "Repeats monthly.",
  repeatsNext: (date: string) => `Repeats monthly. Next on ${date}.`,
  fromRepeat: "From a monthly repeat. It does not repeat again.",
  copyNoReceipt: "This copy has no receipt. Each month's bill has its own file.",
  savedNoReceipt: "Saved, but the receipt did not upload. Open the expense and add it again.",
  projectsCut: (total: number) =>
    `This list shows the first ${EXPENSE_PICKER_LIMIT} of ${total} projects. A project further down is not in this list.`,
  contactsCut: (total: number) =>
    `This list shows the first ${EXPENSE_PICKER_LIMIT} of ${total} customers. A customer further down is not in this list.`,
} as const;

/** The same day in another month, or that month's last day when the day is short. */
export function repeatPeriod(spentOn: string, months: number): string {
  const [yearPart = "1970", monthPart = "01", dayPart = "01"] = spentOn.split("-");
  const first = new Date(Date.UTC(Number(yearPart), Number(monthPart) - 1 + months, 1));
  const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const kept = Math.min(Number(dayPart), lastDay);
  const month = String(first.getUTCMonth() + 1).padStart(2, "0");
  return `${first.getUTCFullYear()}-${month}-${String(kept).padStart(2, "0")}`;
}

/** The next month the daily job will fill, from the original's own day. */
export function nextRepeatDate(spentOn: string, today: string): string {
  let months = 1;
  let period = repeatPeriod(spentOn, months);
  while (period <= today && months < 240) {
    months += 1;
    period = repeatPeriod(spentOn, months);
  }
  return period;
}

/** `receipt-2026-12-23-hosting.pdf`, with the stored file's own ending. */
export function receiptFileName(
  spentOn: string,
  category: ExpenseCategory,
  storedName: string | null,
): string {
  const dot = storedName ? storedName.lastIndexOf(".") : -1;
  const extension = dot >= 0 && storedName ? storedName.slice(dot).toLowerCase() : ".pdf";
  const safe = /^\.[a-z0-9]{2,5}$/.test(extension) ? extension : ".pdf";
  return `receipt-${spentOn}-${category}${safe}`;
}

export const EXPENSE_CSV_HEADERS = [
  "Date",
  "Paid to",
  "Category",
  "Project",
  "Customer",
  "Amount",
  "Currency",
  "Note",
  "Receipt file name",
] as const;

/** One CSV row per expense, in the order the export names them. */
export function expenseCsvRows(
  rows: ReadonlyArray<{
    spentOn: string;
    paidTo: string;
    category: ExpenseCategory;
    projectName: string | null;
    contactName: string | null;
    amountCents: number;
    currency: string;
    note: string | null;
    receiptName: string | null;
  }>,
): string[][] {
  return rows.map((row) => [
    row.spentOn,
    row.paidTo,
    EXPENSE_CATEGORY_LABEL[row.category],
    row.projectName ?? "",
    row.contactName ?? "",
    (row.amountCents / 100).toFixed(2),
    row.currency,
    row.note ?? "",
    row.receiptName ?? "",
  ]);
}

export type ExpenseSummaryRow = {
  spentOn: string;
  amountCents: number;
  category: ExpenseCategory;
};

/** Money in one currency, summed. A mixed list counts each currency on its own. */
export function expenseMonthTotalCents(
  rows: ReadonlyArray<{ spentOn: string; amountCents: number; currency: string }>,
  month: string,
  currency: string,
): number {
  return rows
    .filter((row) => row.spentOn.slice(0, 7) === month && row.currency === currency)
    .reduce((sum, row) => sum + row.amountCents, 0);
}

/** The three biggest categories of one month, biggest first. */
export function expenseTopCategories(
  rows: ReadonlyArray<ExpenseSummaryRow & { currency: string }>,
  month: string,
  currency: string,
  limit = 3,
): Array<{ category: ExpenseCategory; totalCents: number }> {
  const totals = new Map<ExpenseCategory, number>();
  for (const row of rows) {
    if (row.spentOn.slice(0, 7) !== month || row.currency !== currency) continue;
    totals.set(row.category, (totals.get(row.category) ?? 0) + row.amountCents);
  }
  return [...totals.entries()]
    .map(([category, totalCents]) => ({ category, totalCents }))
    .sort((left, right) => right.totalCents - left.totalCents || left.category.localeCompare(right.category))
    .slice(0, limit);
}

/** The month before an ISO day, as `YYYY-MM`. */
export function previousMonth(month: string): string {
  const year = Number(month.slice(0, 4));
  const index = Number(month.slice(5, 7));
  const date = new Date(Date.UTC(year, index - 2, 1));
  return date.toISOString().slice(0, 7);
}

export function expenseListTotalCents(
  rows: ReadonlyArray<{ amountCents: number; currency: string }>,
  currency: string,
): number {
  return rows
    .filter((row) => row.currency === currency)
    .reduce((sum, row) => sum + row.amountCents, 0);
}
