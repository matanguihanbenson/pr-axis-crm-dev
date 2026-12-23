export const TODAY_CARD_LIMIT = 3;

export const TODAY_CARD_COPY = {
  title: "Today",
  description: "Late invoices, tasks due, leads to answer and running timers.",
  empty: "Nothing needs you today.",
  infoTitle: "Today",
  infoBody:
    "Shows sent invoices past their due day with money still owed, open tasks due today or earlier, leads with no reply or no contact yet that are older than a day, and timers running now. Staff see their own tasks and their own timer; invoices and leads show the same rows those pages show to staff. The day uses your business time zone.",
  groups: {
    lateInvoices: "Late invoices",
    tasksDue: "Tasks due",
    leadsToAnswer: "Leads to answer",
    runningTimers: "Running timers",
  },
  owedHref: "/reports?view=owed",
  tasksHref: "/tasks",
  leadsHref: "/leads",
  timersHref: "/tasks",
  noCustomer: "No customer",
  noProject: "No project",
  noTask: "No task",
  formerMember: "Former member",
} as const;

export type TodayCardGroupKey = keyof typeof TODAY_CARD_COPY.groups;

export type TodayCardRow = {
  id: string;
  href: string;
  title: string;
  detail: string;
};

export type TodayCardGroup = {
  key: TodayCardGroupKey;
  title: string;
  href: string;
  total: number;
  rows: TodayCardRow[];
  rest: number;
  restLabel: string | null;
};

export type TodayCardData = {
  today: string;
  groups: TodayCardGroup[];
};

export function todayCardRestLabel(key: TodayCardGroupKey, rest: number): string {
  if (key === "lateInvoices") {
    return `${rest} more late ${rest === 1 ? "invoice" : "invoices"}`;
  }
  if (key === "tasksDue") {
    return `${rest} more ${rest === 1 ? "task" : "tasks"}`;
  }
  return `${rest} more ${rest === 1 ? "lead" : "leads"}`;
}
