import { invoiceMoneyWords } from "@/lib/invoice-words";

export const INVOICE_REPEAT_FREQUENCIES = ["weekly", "monthly", "quarterly", "yearly"] as const;

export type InvoiceRepeatFrequency = (typeof INVOICE_REPEAT_FREQUENCIES)[number];
export type InvoiceRepeatState = "active" | "paused" | "stopped";

export const INVOICE_REPEAT_FREQUENCY_OPTIONS: Array<{
  value: InvoiceRepeatFrequency;
  label: string;
}> = [
  { value: "weekly", label: "Every week" },
  { value: "monthly", label: "Every month" },
  { value: "quarterly", label: "Every 3 months" },
  { value: "yearly", label: "Every year" },
];

export const INVOICE_REPEAT = {
  title: "Repeats",
  press: "Repeat this invoice",
  modalTitle: "Repeat this invoice",
  modalDescription:
    "Choose how often and the first day. Each new invoice opens as a draft. Nothing is sent on its own.",
  frequency: "How often",
  firstDay: "First day",
  save: "Save repeat",
  saving: "Saving",
  saved: "Repeat saved",
  savedDetail: "A new draft will open on the next date.",
  failed: "The repeat was not saved. Try again.",
  badDay: "Choose a valid first day.",
  pastDay: "Choose today or a later day.",
  notRepeatable: "Only a draft or sent invoice can repeat.",
  notFound: "That repeat is not in this business.",
  stoppedClosed: "A stopped repeat cannot start again.",
  empty: "No repeat is set on this invoice.",
  customerEmpty: "No repeat is set for this customer.",
  next: "Next draft",
  active: "Active",
  paused: "Paused",
  stopped: "Stopped",
  pause: "Pause",
  resume: "Resume",
  stop: "Stop",
  pauseTitle: "Pause this repeat?",
  pauseDescription: "No new draft opens while it is paused. You can resume it later.",
  pauseConfirm: "Pause repeat",
  pauseDone: "Repeat paused",
  pauseDetail: "No new draft opens while it is paused.",
  resumeDone: "Repeat resumed",
  resumeDetail: "The next draft will open on the next date.",
  stopTitle: "Stop this repeat?",
  stopDescription: "This repeat will make no more drafts. It cannot be started again.",
  stopConfirm: "Stop repeat",
  stoppedToast: "Repeat stopped",
  stoppedDetail: "This repeat will make no more drafts.",
  stateFailed: "The repeat was not changed. Try again.",
} as const;

export function isInvoiceRepeatFrequency(value: string): value is InvoiceRepeatFrequency {
  return (INVOICE_REPEAT_FREQUENCIES as readonly string[]).includes(value);
}

export function isValidIsoDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function invoiceRepeatOrdinal(day: number): string {
  const mod100 = day % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`;
  const mod10 = day % 10;
  if (mod10 === 1) return `${day}st`;
  if (mod10 === 2) return `${day}nd`;
  if (mod10 === 3) return `${day}rd`;
  return `${day}th`;
}

export function repeatRuleWords(input: {
  customerName: string;
  totalCents: number;
  currency: string | null;
  frequency: InvoiceRepeatFrequency;
  firstDate: string;
}): string {
  const customer = input.customerName.trim() || "the customer";
  const amount = invoiceMoneyWords(input.totalCents, input.currency);
  const date = new Date(`${input.firstDate}T00:00:00.000Z`);
  const valid = isValidIsoDay(input.firstDate) && !Number.isNaN(date.getTime());
  const day = valid ? date.getUTCDate() : 1;
  const weekday = valid
    ? new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "UTC" }).format(date)
    : "Monday";
  const month = valid
    ? new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" }).format(date)
    : "January";
  const head = `A new draft for ${customer}, ${amount},`;
  if (input.frequency === "weekly") return `${head} every week on ${weekday}.`;
  if (input.frequency === "monthly") {
    return `${head} on the ${invoiceRepeatOrdinal(day)} of every month.`;
  }
  if (input.frequency === "quarterly") {
    return `${head} on the ${invoiceRepeatOrdinal(day)} of every 3 months.`;
  }
  return `${head} on the ${invoiceRepeatOrdinal(day)} of ${month} every year.`;
}
