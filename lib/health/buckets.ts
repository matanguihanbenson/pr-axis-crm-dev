import type { HealthWindow } from "@/lib/modules/health";

const BUCKET_COUNT: Record<HealthWindow, number> = {
  hourly: 24,
  daily: 7,
  weekly: 12,
  monthly: 12,
  yearly: 5,
};

function floorDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function floorWeek(date: Date): Date {
  const day = floorDay(date);
  const offset = (day.getUTCDay() + 6) % 7;
  day.setUTCDate(day.getUTCDate() - offset);
  return day;
}

function floorMonth(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

function floorYear(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
}

function step(date: Date, window: HealthWindow, amount: number): Date {
  const next = new Date(date);
  if (window === "hourly") next.setUTCHours(next.getUTCHours() + amount);
  if (window === "daily") next.setUTCDate(next.getUTCDate() + amount);
  if (window === "weekly") next.setUTCDate(next.getUTCDate() + amount * 7);
  if (window === "monthly") next.setUTCMonth(next.getUTCMonth() + amount);
  if (window === "yearly") next.setUTCFullYear(next.getUTCFullYear() + amount);
  return next;
}

const START_OF_WINDOW: Record<HealthWindow, (date: Date) => Date> = {
  hourly: floorDay,
  daily: floorDay,
  weekly: floorWeek,
  monthly: floorMonth,
  yearly: floorYear,
};

export function bucketStarts(window: HealthWindow, now: Date): Date[] {
  const count = BUCKET_COUNT[window];
  const current = START_OF_WINDOW[window](now);
  // Hourly covers the current UTC day; every other window ends at its current bucket.
  const first = window === "hourly" ? current : step(current, window, 1 - count);
  return Array.from({ length: count }, (_, index) => step(first, window, index));
}

export function bucketLabels(
  date: Date,
  window: HealthWindow,
): { label: string; axisLabel: string } {
  if (window === "hourly") {
    const hour = date.getUTCHours();
    const display = hour % 12 || 12;
    const label = `${display}${hour < 12 ? "am" : "pm"}`;
    return { label, axisLabel: label };
  }
  if (window === "daily") {
    return {
      label: new Intl.DateTimeFormat("en-US", {
        weekday: "long",
        timeZone: "UTC",
      }).format(date),
      axisLabel: new Intl.DateTimeFormat("en-US", {
        weekday: "short",
        timeZone: "UTC",
      }).format(date),
    };
  }
  if (window === "monthly") {
    const month = new Intl.DateTimeFormat("en-US", {
      month: "short",
      timeZone: "UTC",
    }).format(date);
    const year = new Intl.DateTimeFormat("en-US", {
      year: "numeric",
      timeZone: "UTC",
    }).format(date);
    return { label: `${month} ${year}`, axisLabel: month };
  }
  if (window === "yearly") {
    const label = new Intl.DateTimeFormat("en-US", {
      year: "numeric",
      timeZone: "UTC",
    }).format(date);
    return { label, axisLabel: label };
  }
  const label = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(date);
  return { label, axisLabel: label };
}

export function bucketIndex(time: number, starts: readonly Date[]): number {
  for (let index = starts.length - 1; index >= 0; index -= 1) {
    const start = starts[index];
    if (start && time >= start.getTime()) return index;
  }
  return -1;
}
