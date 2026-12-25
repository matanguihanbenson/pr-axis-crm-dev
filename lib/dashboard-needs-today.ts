import { canSeeMoney } from "@/lib/auth/roles";
import { calendarMonthHref } from "@/lib/calendar-month";
import { followUpDays, followUpHref } from "@/lib/follow-ups";
import { invoiceListHref } from "@/lib/invoice-list";
import { quoteListHref } from "@/lib/quote-list";
import type { Role } from "@/lib/db/types";

/**
 * The Dashboard "What needs you today" strip: four counts, each a link to its
 * own filtered list, with one plain line under each count. A zero count is a
 * calm line instead of a zero; when every card is zero, one clear line replaces
 * the strip. No money is ever part of a line.
 */

export const NEEDS_TODAY_KEYS = ["invoices", "quotes", "tasks", "appointments"] as const;
export type NeedsTodayKey = (typeof NEEDS_TODAY_KEYS)[number];

export const NEEDS_TODAY_COPY = {
  title: "What needs you today",
  allClear: "Nothing is waiting on you today.",
  invoices: {
    one: "invoice past due",
    many: "invoices past due",
    empty: "No invoices past due",
    quietDetail: "Past the due day and still owed",
  },
  quotes: {
    one: "quote waiting on a reply",
    many: "quotes waiting on a reply",
    empty: "No quotes are waiting on a reply",
    detail: "Sent and not answered yet",
  },
  tasks: {
    one: "task due today or late",
    many: "tasks due today or late",
    empty: "No tasks are due today or late",
    detail: "Due today or late",
  },
  appointments: {
    one: "appointment today",
    many: "appointments today",
    empty: "No appointments today",
    detail: "On your calendar for today",
  },
} as const;

export type NeedsTodayCounts = {
  invoices: { count: number; oldestDaysLate: number | null };
  quotes: { count: number };
  tasks: { count: number; oldestDueDate: string | null };
  appointments: { count: number; firstTime: string | null };
};

export type NeedsTodayItem = {
  key: NeedsTodayKey;
  href: string;
  count: number;
  phrase: string;
  line: string;
  detail: string | null;
  empty: string;
};

export type NeedsTodayData = {
  items: NeedsTodayItem[];
  allClear: boolean;
};

export type NeedsTodayInput = {
  today: string;
  role: Role;
  enabled: {
    invoices: boolean;
    quotes: boolean;
    tasks: boolean;
    appointments: boolean;
  };
  counts: NeedsTodayCounts;
};

function countText(count: number): string {
  return Math.max(0, Math.trunc(count)).toLocaleString("en-US");
}

export function needsTodayLine(key: NeedsTodayKey, count: number): string {
  const copy = NEEDS_TODAY_COPY[key];
  const safe = Math.max(0, Math.trunc(count));
  return `${countText(safe)} ${safe === 1 ? copy.one : copy.many}`;
}

export function oldestLateLine(days: number | null): string | null {
  if (days === null || !Number.isFinite(days) || days <= 0) return null;
  const whole = Math.trunc(days);
  return `The oldest is ${countText(whole)} ${whole === 1 ? "day" : "days"} late`;
}

export function tasksOldestLine(
  oldestDueDate: string | null,
  today: string,
  count: number,
): string | null {
  if (!oldestDueDate || count <= 0) return null;
  const lateDays = -followUpDays(today, oldestDueDate);
  if (lateDays > 0) return oldestLateLine(lateDays);
  if (lateDays === 0) return count === 1 ? "Due today" : "All are due today";
  return null;
}

export function firstVisitTime(detail: string | null | undefined): string | null {
  if (!detail) return null;
  const [time] = detail.split(" · ");
  const trimmed = time?.trim();
  return trimmed ? trimmed : null;
}

export function needsTodayHref(
  key: NeedsTodayKey,
  today: string,
  staff: boolean,
): string {
  switch (key) {
    case "invoices":
      return invoiceListHref({ filter: "overdue" });
    case "quotes":
      return quoteListHref({ status: "waiting" });
    case "tasks":
      return followUpHref({ due: "today", owner: staff ? "me" : null });
    case "appointments":
      return calendarMonthHref(today.slice(0, 7), { day: today });
  }
}

function detailFor(key: NeedsTodayKey, counts: NeedsTodayCounts, today: string): string | null {
  if (key === "invoices") {
    if (counts.invoices.count <= 0) return null;
    return oldestLateLine(counts.invoices.oldestDaysLate) ?? NEEDS_TODAY_COPY.invoices.quietDetail;
  }
  if (key === "quotes") {
    return counts.quotes.count > 0 ? NEEDS_TODAY_COPY.quotes.detail : null;
  }
  if (key === "tasks") {
    if (counts.tasks.count <= 0) return null;
    return (
      tasksOldestLine(counts.tasks.oldestDueDate, today, counts.tasks.count) ??
      NEEDS_TODAY_COPY.tasks.detail
    );
  }
  return counts.appointments.count > 0
    ? counts.appointments.firstTime
      ? `The first starts at ${counts.appointments.firstTime}`
      : NEEDS_TODAY_COPY.appointments.detail
    : null;
}

export function buildNeedsToday(input: NeedsTodayInput): NeedsTodayData {
  const staff = input.role === "client_user";
  const show = {
    invoices: input.enabled.invoices && canSeeMoney(input.role),
    quotes: input.enabled.quotes,
    tasks: input.enabled.tasks,
    appointments: input.enabled.appointments,
  };
  const items: NeedsTodayItem[] = [];
  for (const key of NEEDS_TODAY_KEYS) {
    if (!show[key]) continue;
    const count =
      key === "invoices"
        ? input.counts.invoices.count
        : key === "quotes"
          ? input.counts.quotes.count
          : key === "tasks"
            ? input.counts.tasks.count
            : input.counts.appointments.count;
    const copy = NEEDS_TODAY_COPY[key];
    const safe = Math.max(0, Math.trunc(count));
    const phrase = safe === 1 ? copy.one : copy.many;
    const line = `${countText(safe)} ${phrase}`;
    const detail = detailFor(key, input.counts, input.today);
    items.push({
      key,
      href: needsTodayHref(key, input.today, staff),
      count: safe,
      phrase,
      line,
      detail,
      empty: copy.empty,
    });
  }
  return {
    items,
    allClear: items.length > 0 && items.every((item) => item.count === 0),
  };
}
