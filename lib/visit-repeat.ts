import { addDays } from "@/lib/booking";
import { DEFAULT_WORK_WORD, workWords } from "@/lib/visit-words";

export const REPEAT_CHOICES = [
  { value: "0", label: "Does not repeat" },
  { value: "1", label: "Every week" },
  { value: "2", label: "Every 2 weeks" },
  { value: "4", label: "Every 4 weeks" },
] as const;

export const REPEAT_WEEKS = [0, 1, 2, 4] as const;
export const REPEAT_MIN = 2;
export const REPEAT_MAX = 26;
export const REPEAT_DEFAULT = 6;
export const REPEAT_COUNT_ERROR = `Choose how many visits, from ${REPEAT_MIN} to ${REPEAT_MAX}.`;

export function repeatWeeksFrom(value: unknown): (typeof REPEAT_WEEKS)[number] {
  const number = Number(value);
  return (REPEAT_WEEKS as readonly number[]).includes(number)
    ? (number as (typeof REPEAT_WEEKS)[number])
    : 0;
}

/** The first date plus each whole-week step, as date keys. */
export function repeatDates(date: string, weeks: number, count: number): string[] {
  return Array.from({ length: count }, (_, index) => addDays(date, index * weeks * 7));
}

/** "14 Jan, 2:00 PM" in the business time zone. */
export function visitMomentWords(iso: string, timeZone: string): string {
  const value = new Date(iso);
  const day = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    timeZone,
  }).format(value);
  const time = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(value);
  return `${day}, ${time}`;
}

export function visitSlotTakenWords(when: string, workWord: unknown = DEFAULT_WORK_WORD): string {
  return `${when} already has a ${workWords(workWord).lowerOne} for this person. Nothing was saved.`;
}
