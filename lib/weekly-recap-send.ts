import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { dateInZone } from "@/lib/booking";
import { AppError } from "@/lib/errors";
import { logHealthEvent } from "@/lib/errors/log";
import { invoiceMoneyWords } from "@/lib/invoice-words";
import { mailFailureLine } from "@/lib/mail-failure-words";
import { sendMail, type MailSendReason } from "@/lib/mail/send";
import { APP_ORIGIN } from "@/lib/onboarding";
import {
  RECAP_COPY,
  recapAlreadySent,
  recapDue,
  recapMailBody,
  recapMailHtml,
  recapRange,
  weekday,
} from "@/lib/weekly-recap";
import {
  claimRecapWeek,
  listRecapBusinesses,
  readOwnerEmail,
  readRecapNumbers,
  releaseRecapWeek,
  type RecapBusiness,
} from "@/lib/db/weekly-recap";

/**
 * The Monday recap. The daily cron route calls this once, so the business day
 * decides: only a Monday at 8 in the morning or later sends. The week's Monday
 * is claimed before the send, so a second run in the same week does nothing,
 * and a refused send gives the week back for the next daily run.
 *
 * The send goes through `sendMail`, so the paused mail, plan and day caps and
 * the sender check are the app's own. `mail_outbox.reason` says `recap`.
 */

const RECAP_REASON = "recap" as MailSendReason;

const REPORTS_LINK = `${APP_ORIGIN.replace(/\/+$/, "")}/reports`;

export function recapLink(origin: string = APP_ORIGIN): string {
  return `${origin.replace(/\/+$/, "")}/reports`;
}

function localHour(now: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const hour = parts.find((part) => part.type === "hour")?.value ?? "0";
  return Number(hour) % 24;
}

export type RecapOutcome = {
  tenantId: string;
  business: string;
  outcome: "sent" | "skipped" | "refused";
  detail: string | null;
};

export type RecapRun = {
  sent: number;
  skipped: number;
  refused: number;
  outcomes: RecapOutcome[];
};

/**
 * One business. `from` is the platform sender. The tests call this with a fixed
 * clock, so they never read the real time.
 */
export async function sendRecapForBusiness(
  admin: SupabaseClient,
  business: RecapBusiness,
  options: { from: string; now?: Date; force?: boolean },
): Promise<RecapOutcome> {
  const now = options.now ?? new Date();
  const timeZone = business.timezone || "Asia/Manila";
  const today = dateInZone(now, timeZone);
  const base = { tenantId: business.id, business: business.business_name };

  if (!options.force) {
    const due = recapDue({ isMonday: weekday(today) === 0, localHour: localHour(now, timeZone) });
    if (!due) return { ...base, outcome: "skipped", detail: "not_monday_morning" };
  }

  const range = recapRange(today);
  if (recapAlreadySent(business.last_recap_week, range.weekStart)) {
    return { ...base, outcome: "skipped", detail: "already_sent" };
  }

  const owner = await readOwnerEmail(admin, business.id);
  if (!owner.ok) return { ...base, outcome: "refused", detail: owner.error.message };
  if (!owner.data) {
    return { ...base, outcome: "refused", detail: "no_owner_email" };
  }

  const numbers = await readRecapNumbers(admin, business, range, today);
  if (!numbers.ok) return { ...base, outcome: "refused", detail: numbers.error.message };

  const claimed = await claimRecapWeek(admin, business.id, range.weekStart);
  if (!claimed.ok) return { ...base, outcome: "refused", detail: claimed.error.message };
  if (!claimed.data) return { ...base, outcome: "skipped", detail: "already_sent" };

  const copy = {
    businessName: business.business_name,
    rangeWords: range.words,
    numbers: numbers.data,
    money: (cents: number) => invoiceMoneyWords(cents, business.currency_code),
    link: recapLink(),
  };

  const sent = await sendMail(admin, {
    tenantId: business.id,
    reason: RECAP_REASON,
    messageKey: `recap:${range.weekStart}`,
    draft: {
      from: { address: options.from, name: business.business_name },
      to: [owner.data],
      subject: RECAP_COPY.subject(business.business_name),
      text: recapMailBody(copy),
      html: recapMailHtml(copy),
    },
  });

  if (!sent.ok) {
    await releaseRecapWeek(admin, business.id, range.weekStart);
    await logHealthEvent(
      admin,
      new AppError("CRM_MAIL_SEND_FAILED", {
        detail: {
          stage: "weekly-recap",
          tenantId: business.id,
          week: range.weekStart,
          reason: sent.reason,
          message: sent.message,
        },
      }),
      { tenantId: business.id, module: "mail" },
    );
    return { ...base, outcome: "refused", detail: mailFailureLine(sent.message) };
  }

  return { ...base, outcome: "sent", detail: range.weekStart };
}

/** Every business with the recap on, one after another. */
export async function sendWeeklyRecaps(
  admin: SupabaseClient,
  options: { from: string; now?: Date },
): Promise<RecapRun> {
  const businesses = await listRecapBusinesses(admin);
  const run: RecapRun = { sent: 0, skipped: 0, refused: 0, outcomes: [] };
  if (!businesses.ok) return run;

  for (const business of businesses.data) {
    const outcome = await sendRecapForBusiness(admin, business, {
      from: options.from,
      now: options.now,
    });
    if (outcome.outcome === "sent") run.sent += 1;
    else if (outcome.outcome === "skipped") run.skipped += 1;
    else run.refused += 1;
    run.outcomes.push(outcome);
  }
  return run;
}
