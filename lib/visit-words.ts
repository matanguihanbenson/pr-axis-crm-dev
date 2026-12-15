export const WORK_WORD_IDS = ["visit", "session", "call", "project", "booking"] as const;

export type WorkWord = (typeof WORK_WORD_IDS)[number];

export type WorkWordWords = {
  /** Title case, singular: Visit. */
  one: string;
  /** Title case, plural: Visits. */
  many: string;
  /** Sentence case, singular: visit. */
  lowerOne: string;
  /** Sentence case, plural: visits. */
  lowerMany: string;
};

export const WORK_WORDS: Record<WorkWord, WorkWordWords> = {
  visit: { one: "Visit", many: "Visits", lowerOne: "visit", lowerMany: "visits" },
  session: { one: "Session", many: "Sessions", lowerOne: "session", lowerMany: "sessions" },
  call: { one: "Call", many: "Calls", lowerOne: "call", lowerMany: "calls" },
  project: { one: "Project", many: "Projects", lowerOne: "project", lowerMany: "projects" },
  booking: { one: "Booking", many: "Bookings", lowerOne: "booking", lowerMany: "bookings" },
};

export const DEFAULT_WORK_WORD: WorkWord = "visit";
/** The URL and tab key stays stable when the business changes its word. */
export const WORK_TAB_KEY = "visits";

export const WORK_WORD_OPTIONS = WORK_WORD_IDS.map((id) => ({
  value: id,
  label: WORK_WORDS[id].one,
}));

export const WORK_WORD_SENTENCE = "This word is used across the app, and on your booking page.";

/** Default-word copy that the help articles name. Screens build the same sentences from WORK_WORDS. */
export const WORK_WORD_DEFAULT_COPY = {
  add: "Add visit",
  edit: "Edit visit",
  howMany: "How many visits",
  saved: "Visit saved",
  added: "Visits added",
  formDescription: "The customer, the service, the time, how it happens and the person who handles it.",
} as const;

export function workWordFrom(value: unknown): WorkWord {
  return typeof value === "string" && (WORK_WORD_IDS as readonly string[]).includes(value)
    ? (value as WorkWord)
    : DEFAULT_WORK_WORD;
}

export function workWords(value: unknown): WorkWordWords {
  return WORK_WORDS[workWordFrom(value)];
}

export function workCountWords(count: number, value: unknown): string {
  const words = workWords(value);
  return `${count} ${count === 1 ? words.lowerOne : words.lowerMany}`;
}

export const WORK_WORD_EMPTY = {
  cancelled: (value: unknown) => `This ${workWords(value).lowerOne} was cancelled.`,
  none: (value: unknown) => {
    const word = workWords(value);
    return `No ${word.lowerOne} is booked yet. Book one from the calendar, and it will show here.`;
  },
};

export const METHOD_STAFF_LABEL = "Handled by";

export function repeatCountError(value: unknown): string {
  return `Choose how many ${workWords(value).lowerMany}, from 2 to 26.`;
}

export function visitSlotTakenWords(when: string, value: unknown): string {
  return `${when} already has a ${workWords(value).lowerOne} for this person. Nothing was saved.`;
}
