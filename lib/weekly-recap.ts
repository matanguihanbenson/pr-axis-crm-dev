/**
 * The words and the rules of the Monday recap email. No database call lives
 * here, so the sender, the page and the tests share one week rule and one
 * sentence shape.
 */

export const RECAP_COPY = {
  settingTitle: "Weekly recap email",
  settingLine: "One short email each Monday morning with your week.",
  helpLink: "How the weekly recap works",
  helpHref: "/support/guides/account/weekly-recap",
  saving: "Saving the recap setting...",
  saved: "Recap setting saved",
  notSaved: "Not saved",
  subject: (businessName: string) => `Your week at ${businessName}`,
  emptyLine: "Nothing new came in last week, and nothing is waiting on you.",
  links: {
    reports: "Open Reports",
    quotes: "Open Quotes",
    tasks: "Open Tasks",
    leads: "Open Leads",
  },
  labels: {
    leads: "New leads",
    quotesSent: "Quotes sent",
    quotesAccepted: "Quotes accepted",
    quotesWaiting: "Quotes waiting on a reply",
    moneyPaid: "Money received",
    stillOwed: "Still owed now",
    late: "Late invoices",
    tasks: "Tasks due in the next 7 days",
  },
} as const;

export type RecapNumbers = {
  newLeads: number;
  quotesSent: number;
  quotesAccepted: number;
  /** Sent and not answered or ended, the Quotes page waiting filter. */
  quotesWaiting: number;
  acceptedValueCents: number;
  moneyPaidCents: number;
  stillOwedCents: number;
  lateCount: number;
  lateCents: number;
  tasksDue: number;
};

export type RecapRange = {
  /** Monday of last week, a plain date. */
  weekStart: string;
  /** First day of last week, a plain date. */
  from: string;
  /** Last day of last week, a plain date. */
  to: string;
  /** "8 to 14 December" */
  words: string;
};

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const DAY = 86_400_000;

function toUtc(date: string): number {
  return Date.UTC(
    Number(date.slice(0, 4)),
    Number(date.slice(5, 7)) - 1,
    Number(date.slice(8, 10)),
  );
}

function toDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function shiftDays(date: string, days: number): string {
  return toDate(toUtc(date) + days * DAY);
}

/** 0 is Monday and 6 is Sunday. */
export function weekday(date: string): number {
  return (new Date(toUtc(date)).getUTCDay() + 6) % 7;
}

/** The Monday of the week the date falls in. */
export function weekStartOf(date: string): string {
  return shiftDays(date, -weekday(date));
}

export function monthDayWords(date: string): string {
  const month = MONTHS[Number(date.slice(5, 7)) - 1] ?? "";
  return `${Number(date.slice(8, 10))} ${month}`;
}

/** "8 to 14 December", or "29 November to 5 December" across a month. */
export function rangeWords(from: string, to: string): string {
  const sameMonth = from.slice(0, 7) === to.slice(0, 7);
  if (sameMonth) {
    return `${Number(from.slice(8, 10))} to ${monthDayWords(to)}`;
  }
  return `${monthDayWords(from)} to ${monthDayWords(to)}`;
}

/**
 * Last week is the seven days before today, midnight to midnight in the
 * business day: yesterday back to seven days ago.
 */
export function recapRange(today: string): RecapRange {
  const from = shiftDays(today, -7);
  const to = shiftDays(today, -1);
  return { weekStart: weekStartOf(from), from, to, words: rangeWords(from, to) };
}

/**
 * The send gate: Monday in the business time zone, at 8 in the morning or
 * later. Any other day waits for Monday; a later run the same Monday still
 * sends, so a failed morning tries again.
 */
export function recapDue(input: { isMonday: boolean; localHour: number }): boolean {
  return input.isMonday && input.localHour >= 8;
}

/**
 * The week is already sent when the stored Monday is this week's Monday. A
 * date from an older week still allows the send, so a missed Monday catches up.
 */
export function recapAlreadySent(lastRecapWeek: string | null, weekStart: string): boolean {
  if (!lastRecapWeek) return false;
  return lastRecapWeek >= weekStart;
}

export type RecapMailCopy = {
  businessName: string;
  rangeWords: string;
  numbers: RecapNumbers;
  money: (cents: number) => string;
  links: Array<{ label: string; url: string }>;
};

/** One link to each page the email talks about. */
export function recapLinks(origin: string): Array<{ label: string; url: string }> {
  const base = origin.replace(/\/+$/, "");
  return [
    { label: RECAP_COPY.links.reports, url: `${base}/reports` },
    { label: RECAP_COPY.links.quotes, url: `${base}/quotes` },
    { label: RECAP_COPY.links.tasks, url: `${base}/tasks` },
    { label: RECAP_COPY.links.leads, url: `${base}/leads` },
  ];
}

/** Nothing to report: no new work, no money, nothing overdue. */
export function recapHasNews(numbers: RecapNumbers): boolean {
  return (
    numbers.newLeads > 0 ||
    numbers.quotesSent > 0 ||
    numbers.quotesWaiting > 0 ||
    numbers.moneyPaidCents > 0 ||
    numbers.stillOwedCents > 0 ||
    numbers.lateCount > 0 ||
    numbers.tasksDue > 0
  );
}

function countWords(count: number, one: string, many: string): string {
  return count === 1 ? `1 ${one}` : `${count} ${many}`;
}

/** The plain lines of the email. The same lines go into the HTML version. */
export function recapMailLines(copy: RecapMailCopy): Array<{ label: string; value: string }> {
  const { numbers, money } = copy;
  return [
    { label: RECAP_COPY.labels.leads, value: String(numbers.newLeads) },
    { label: RECAP_COPY.labels.quotesSent, value: String(numbers.quotesSent) },
    {
      label: RECAP_COPY.labels.quotesAccepted,
      value: `${numbers.quotesAccepted} (${money(numbers.acceptedValueCents)})`,
    },
    { label: RECAP_COPY.labels.quotesWaiting, value: String(numbers.quotesWaiting) },
    { label: RECAP_COPY.labels.moneyPaid, value: money(numbers.moneyPaidCents) },
    { label: RECAP_COPY.labels.stillOwed, value: money(numbers.stillOwedCents) },
    {
      label: RECAP_COPY.labels.late,
      value: `${countWords(numbers.lateCount, "invoice", "invoices")}, ${money(numbers.lateCents)}`,
    },
    { label: RECAP_COPY.labels.tasks, value: String(numbers.tasksDue) },
  ];
}

export function recapMailBody(copy: RecapMailCopy): string {
  return [
    `Here is your week at ${copy.businessName}, ${copy.rangeWords}.`,
    "",
    ...(recapHasNews(copy.numbers)
      ? recapMailLines(copy).map((line) => `${line.label}: ${line.value}`)
      : [RECAP_COPY.emptyLine]),
    "",
    ...copy.links.map((link) => `${link.label}: ${link.url}`),
    "",
    copy.businessName,
  ].join("\n");
}

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/**
 * The same letter as plain HTML: the app's font stack, the existing text and
 * muted colours, bold labels and one link. No table, no button, no new layout.
 */
export function recapMailHtml(copy: RecapMailCopy): string {
  const rows = recapHasNews(copy.numbers)
    ? recapMailLines(copy)
        .map(
          (line) =>
            `<p style="margin:0 0 8px 0;font-size:15px;line-height:22px;color:#1B1F24;"><strong>${escapeHtml(line.label)}:</strong> ${escapeHtml(line.value)}</p>`,
        )
        .join("")
    : `<p style="margin:0 0 8px 0;font-size:15px;line-height:22px;color:#1B1F24;">${escapeHtml(RECAP_COPY.emptyLine)}</p>`;
  const links = copy.links
    .map(
      (link) =>
        `<p style="margin:8px 0 0 0;font-size:15px;line-height:22px;"><a href="${escapeHtml(link.url)}" style="color:#1B1F24;">${escapeHtml(link.label)}</a></p>`,
    )
    .join("");
  return [
    '<!doctype html><html><body style="margin:0;padding:24px;background:#F4F5F6;">',
    '<div style="max-width:560px;margin:0 auto;padding:24px;background:#FFFFFF;border-radius:4px;',
    'font-family:ui-sans-serif,system-ui,-apple-system,\'Segoe UI\',Roboto,Arial,sans-serif;color:#1B1F24;">',
    `<p style="margin:0 0 16px 0;font-size:15px;line-height:22px;">Your week at ${escapeHtml(copy.businessName)}, ${escapeHtml(copy.rangeWords)}.</p>`,
    rows,
    `<div style="margin-top:16px;">${links}</div>`,
    `<p style="margin:16px 0 0 0;font-size:14px;line-height:20px;color:#5A6169;">${escapeHtml(copy.businessName)}</p>`,
    "</div></body></html>",
  ].join("");
}
