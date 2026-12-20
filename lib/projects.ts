/**
 * The fixed project stages and the pure helpers that read them. This file holds
 * no database call, so a client component and a server page share the words.
 */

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
  notes: "No notes for this project yet.",
  companyMissing: "No company is linked to this project yet.",
  tasks: "No task is linked to this project yet.",
  quotes: "No quote is linked to this project yet.",
  invoices: "No invoices on this project.",
  visits: "No visits on this project.",
  activity: "No activity recorded yet.",
} as const;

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
};

export type ProjectInvoiceMoneyRow = {
  state: "draft" | "sent" | "paid" | "void";
  totalCents: number;
  paidCents: number;
  owedCents: number;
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
};

/**
 * Draft and void invoices are not invoiced money yet. A sent invoice counts its
 * total and payments; a paid invoice counts as fully paid even when it was
 * marked paid by hand instead of with recorded payments.
 */
export function projectMoneyTotals(invoices: ReadonlyArray<ProjectInvoiceMoneyRow>): ProjectMoney {
  let totalInvoicedCents = 0;
  let totalPaidCents = 0;
  let owedCents = 0;
  let currency: string | null = null;
  for (const invoice of invoices) {
    if (!currency) currency = invoice.currency || null;
    if (invoice.state === "sent" || invoice.state === "paid") {
      totalInvoicedCents += invoice.totalCents;
    }
    if (invoice.state === "paid" && !invoice.paidByPayments) {
      totalPaidCents += invoice.totalCents;
    } else if (invoice.state === "sent" || invoice.state === "paid") {
      totalPaidCents += invoice.paidCents;
    }
    if (invoice.state === "sent") owedCents += invoice.owedCents;
  }
  return {
    invoiceCount: invoices.length,
    totalInvoicedCents,
    totalPaidCents,
    owedCents,
    currency,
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
