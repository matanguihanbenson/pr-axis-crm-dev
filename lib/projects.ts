/**
 * The fixed project stages and the pure helpers that read them. This file holds
 * no database call, so a client component and a server page share the words.
 */

import { invoicePaidCents } from "@/lib/money-paid";

export const PROJECT_STAGES = ["plan", "in_progress", "review", "done", "cancelled"] as const;

export type ProjectStage = (typeof PROJECT_STAGES)[number];

export const PROJECT_STAGE_LABEL: Record<ProjectStage, string> = {
  plan: "Plan",
  in_progress: "In progress",
  review: "Review",
  done: "Done",
  cancelled: "Cancelled",
};

export const PROJECT_STAGE_OPTIONS = PROJECT_STAGES.map((stage) => ({
  value: stage,
  label: PROJECT_STAGE_LABEL[stage],
}));

export function isProjectStage(value: unknown): value is ProjectStage {
  return typeof value === "string" && (PROJECT_STAGES as readonly string[]).includes(value);
}

export function projectStageLabel(stage: ProjectStage): string {
  return PROJECT_STAGE_LABEL[stage];
}

export function projectStageTone(stage: ProjectStage): "neutral" | "ok" | "warn" | "danger" {
  if (stage === "done") return "ok";
  if (stage === "cancelled") return "danger";
  if (stage === "in_progress" || stage === "review") return "warn";
  return "neutral";
}

export const PROJECTS_EMPTY = {
  title: "No projects yet",
  list: "Projects hold the work that runs for a while, like a website build or a monthly retainer. Add the first one to get started.",
  filteredTitle: "No matching projects",
  filtered: "Choose another stage or open all projects.",
  company: "No project is set up for this company yet.",
  person: "No project is set up for this person yet.",
  contact: "No projects yet.",
  notes: "No notes for this project yet.",
  companyMissing: "No company is linked to this project yet.",
  tasks: "No task is linked to this project yet.",
  quotes: "No quote is linked to this project yet.",
  invoices: "No invoices on this project.",
  visits: "No visits on this project.",
  activity: "No activity recorded yet.",
} as const;

export const PROJECT_FROM_QUOTE = {
  press: "Start a project",
  starting: "Starting the project...",
  toast: "Project started",
  failedTitle: "Not started",
  failed: "The project was not started. Try again.",
  confirmTitle: "Start a project from this quote?",
  confirm: (number: string) => `This starts a project from accepted quote ${number}.`,
  nameLabel: "Project name",
  nameHint: "Filled from the quote title. Change it if you like.",
  confirmPress: "Start the project",
  done: (name: string) => `${name} is open on the Plan stage.`,
  open: "Open the project",
  fromLabel: "From quote",
  existing: "This quote already has a project.",
  notAccepted: "Only an accepted quote can start a project.",
  notFound: "That quote is not in this business.",
  noName: "Add a name for this project.",
} as const;

export const PROJECT_PROFIT = {
  title: "Job profit",
  description: "What this job brought in, what it cost, and what is left.",
  invoiced: "Invoiced",
  paid: "Paid",
  costs: "Costs",
  left: "Left",
  beforeHours: "Left is Paid minus Costs. It does not pay your own hours.",
  noInvoices: "No invoices on this project yet.",
  noCosts: "No costs on this project yet.",
  costsOff: "Costs are switched off for this business. Turn on the Expenses module to see them here.",
  openInvoices: "Open invoices",
  openExpenses: "Open expenses",
  showMore: "Show more",
  perHour: (left: string, hours: string, rate: string) =>
    `${left} left over ${hours}, ${rate} an hour.`,
  hoursLine: (hours: string) => `${hours} logged on this project.`,
  noHours: "No hours logged on this project yet, so there is no hourly figure.",
  otherCosts: (total: string, currency: string) =>
    `Costs in ${currency} stay on their own line: ${total}.`,
} as const;

export const PROJECT_MONEY = {
  title: "Money on this project",
  description:
    "The project value, the invoices linked to this project by company or client with the payments recorded against them, and the costs linked to it.",
  value: "Project value",
  invoiced: "Invoiced",
  paid: "Paid",
  owed: "Still owed",
  costs: "Costs",
  left: "Left for you",
  noValue: "No value",
  notCounted: "Not counted",
  empty: "No money on this project yet.",
  costsOff: PROJECT_PROFIT.costsOff,
  notCountedInvoices: (codes: string[]): string =>
    codes.length === 1
      ? `Invoices in ${codes[0]} are not counted.`
      : `Invoices in ${codes.slice(0, -1).join(", ")} and ${codes.at(-1)} are not counted.`,
  notCountedCosts: (total: string, currency: string): string =>
    `Costs in ${currency} are not counted: ${total}.`,
} as const;

export type ProjectMoneyBlock = {
  empty: boolean;
  valueCents: number | null;
  invoicedCents: number;
  paidCents: number;
  owedCents: number;
  /** Null when the Expenses module is off for this business. */
  costsCents: number | null;
  leftCents: number | null;
  invoiceCount: number;
  otherInvoices: string | null;
  otherCosts: Array<{ currency: string; amountCents: number }>;
};

/**
 * The six Money lines in one place. Invoiced, Paid and Still owed come from the
 * invoice reader, Costs only from the expenses tied to the project, and Left
 * for you is Paid minus Costs. Only the business currency is added; another
 * currency keeps its own named line.
 */
export function projectMoneyBlock(input: {
  valueCents: number | null;
  money: ProjectMoney;
  expenses: ReadonlyArray<{ amountCents: number; currency: string }>;
  currency: string | null;
  costsEnabled: boolean;
}): ProjectMoneyBlock {
  const code = (input.currency ?? input.money.currency ?? "USD").toUpperCase();
  const profit = jobProfit(input.money, input.costsEnabled ? input.expenses : [], code);
  return {
    empty:
      input.valueCents == null && input.money.invoiceCount === 0 && input.expenses.length === 0,
    valueCents: input.valueCents,
    invoicedCents: profit.invoicedCents,
    paidCents: profit.paidCents,
    owedCents: input.money.owedCents,
    costsCents: input.costsEnabled ? profit.costsCents : null,
    leftCents: input.costsEnabled ? profit.leftCents : null,
    invoiceCount: input.money.invoiceCount,
    otherInvoices:
      input.money.otherCurrencies.length > 0
        ? PROJECT_MONEY.notCountedInvoices(input.money.otherCurrencies)
        : null,
    otherCosts: profit.otherCosts,
  };
}

export const PROJECT_COST_PAGE_SIZE = 3;

export type JobProfit = {
  invoicedCents: number;
  paidCents: number;
  costsCents: number;
  leftCents: number;
  otherCosts: Array<{ currency: string; amountCents: number }>;
};

/**
 * The four job numbers. Invoiced and Paid come from the invoice money reader, so
 * drafts and void invoices stay out and a recorded payment counts once. Only the
 * business currency is added to Costs; other currencies keep their own line.
 */
export function jobProfit(
  money: ProjectMoney,
  expenses: ReadonlyArray<{ amountCents: number; currency: string }>,
  currency: string,
): JobProfit {
  let costsCents = 0;
  const others = new Map<string, number>();
  for (const expense of expenses) {
    if (expense.currency === currency) {
      costsCents += expense.amountCents;
      continue;
    }
    others.set(expense.currency, (others.get(expense.currency) ?? 0) + expense.amountCents);
  }
  return {
    invoicedCents: money.totalInvoicedCents,
    paidCents: money.totalPaidCents,
    costsCents,
    leftCents: money.totalPaidCents - costsCents,
    otherCosts: [...others.entries()]
      .map(([code, amountCents]) => ({ currency: code, amountCents }))
      .sort((a, b) => a.currency.localeCompare(b.currency)),
  };
}

/** Left over per logged hour, in cents. No hours means no figure. */
export function leftPerHourCents(leftCents: number, minutes: number): number | null {
  if (!Number.isFinite(minutes) || minutes <= 0) return null;
  return Math.round((leftCents * 60) / minutes);
}

export const PROJECT_HEADER_EMPTY = {
  client: "No client",
  company: "No company",
  startDate: "No start date",
  targetDate: "No target date",
  value: "No value",
} as const;

export const PROJECT_RECENT_ACTIVITY = 5;

export type ProjectMoney = {
  invoiceCount: number;
  totalInvoicedCents: number;
  totalPaidCents: number;
  owedCents: number;
  currency: string | null;
  /** Sent invoices past their due day with a balance. */
  overdueCount: number;
  /** Codes of the currencies the business does not count, sorted. */
  otherCurrencies: string[];
};

export type ProjectInvoiceMoneyRow = {
  state: "draft" | "sent" | "paid" | "void";
  totalCents: number;
  paidCents: number;
  owedCents: number;
  overdueDays?: number | null;
  currency: string;
  paidByPayments: boolean;
};

export type ProjectVisit = {
  id: string;
  title: string;
  startsAt: string;
  day: string;
  time: string;
  serviceName: string | null;
  statusWords: string;
  cancelled: boolean;
  href: string;
};

export const PROJECT_MONEY_EMPTY: ProjectMoney = {
  invoiceCount: 0,
  totalInvoicedCents: 0,
  totalPaidCents: 0,
  owedCents: 0,
  currency: null,
  overdueCount: 0,
  otherCurrencies: [],
};

/**
 * Draft and void invoices are not invoiced money yet. A sent invoice counts its
 * total and payments; a paid invoice counts as fully paid even when it was
 * marked paid by hand instead of with recorded payments.
 */
export function projectMoneyTotals(
  invoices: ReadonlyArray<ProjectInvoiceMoneyRow>,
  currency?: string | null,
): ProjectMoney {
  const code = currency === undefined ? undefined : currency ? currency.toUpperCase() : null;
  const counted =
    code === undefined
      ? invoices
      : invoices.filter((invoice) => (invoice.currency ?? "").toUpperCase() === code);
  const others = new Set<string>();
  for (const invoice of invoices) {
    const rowCode = (invoice.currency ?? "").toUpperCase();
    if (code && rowCode && rowCode !== code) others.add(rowCode);
  }
  let totalInvoicedCents = 0;
  let totalPaidCents = 0;
  let owedCents = 0;
  let overdueCount = 0;
  let firstCurrency: string | null = null;
  for (const invoice of counted) {
    if (!firstCurrency) firstCurrency = invoice.currency || null;
    if (invoice.state === "sent" || invoice.state === "paid") {
      totalInvoicedCents += invoice.totalCents;
      // Recorded payments only, the rule the rest of the app counts.
      totalPaidCents += Math.min(invoice.paidCents, invoice.totalCents);
    }
    if (invoice.state === "sent") {
      owedCents += invoice.owedCents;
      if ((invoice.overdueDays ?? 0) > 0) overdueCount += 1;
    }
  }
  return {
    invoiceCount: counted.length,
    totalInvoicedCents,
    totalPaidCents,
    owedCents,
    currency: firstCurrency,
    overdueCount,
    otherCurrencies: [...others].toSorted(),
  };
}

export type ProjectEventKind = "created" | "stage_changed" | "notes_changed";

/** One line for a project timeline row: what happened, not who or when. */
export function projectEventWords(
  kind: ProjectEventKind,
  fromStage: ProjectStage | null = null,
  toStage: ProjectStage | null = null,
): string {
  if (kind === "created") return "Project created";
  if (kind === "notes_changed") return "Notes changed";
  if (kind === "stage_changed") {
    return `Stage changed from ${fromStage ? PROJECT_STAGE_LABEL[fromStage] : "None"} to ${
      toStage ? PROJECT_STAGE_LABEL[toStage] : "None"
    }`;
  }
  return "Project updated";
}

export type ProjectChoice = { id: string; label: string };

export type ProjectDefaults = {
  name?: string;
  company?: ProjectChoice | null;
  contact?: ProjectChoice | null;
  value?: number | null;
  startDate?: string;
  dueDate?: string;
  stage?: ProjectStage;
  notes?: string;
};

/** One won deal's fields, ready for the add dialog: company, person and value. */
export function projectPrefillFromDeal(
  deal: {
    contact_id: string;
    contact_name: string | null;
    value_amount: number | string | null;
  },
  company: ProjectChoice | null,
): ProjectDefaults {
  const parsed = deal.value_amount == null ? null : Number(deal.value_amount);
  const value = parsed != null && Number.isFinite(parsed) ? parsed : null;
  return {
    company: company ?? null,
    contact: { id: deal.contact_id, label: deal.contact_name ?? "Not recorded" },
    value,
  };
}

/**
 * The role rule for the Projects list. It follows Visits: every client role may
 * read the list, and a non-client role gets the not-found page.
 */
export function projectListAllowed(role: string): boolean {
  return role === "client_admin" || role === "client_user";
}

/** The stage filter links, with the number of projects in each stage. */
export function projectStageFilterItems(
  counts: Record<ProjectStage, number>,
  active: ProjectStage | "all",
): Array<{ value: string; label: string; href: string; isActive: boolean }> {
  const total = PROJECT_STAGES.reduce((sum, stage) => sum + counts[stage], 0);
  const item = (value: ProjectStage | "all", label: string, count: number) => ({
    value,
    label: `${label} (${count})`,
    href: value === "all" ? "/projects" : `/projects?stage=${value}`,
    isActive: value === active,
  });
  return [
    item("all", "All", total),
    ...PROJECT_STAGES.map((stage) => item(stage, PROJECT_STAGE_LABEL[stage], counts[stage])),
  ];
}
