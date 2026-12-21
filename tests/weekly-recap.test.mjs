import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  rangeWords,
  recapAlreadySent,
  recapDue,
  recapMailBody,
  recapMailHtml,
  recapRange,
  shiftDays,
  weekday,
  weekStartOf,
} from "../lib/weekly-recap.ts";

const sender = readFileSync("lib/weekly-recap-send.ts", "utf8");
const reader = readFileSync("lib/db/weekly-recap.ts", "utf8");
const migration = readFileSync("supabase/migrations/20261222130000_weekly_recap.sql", "utf8");
const route = readFileSync("app/api/cron/invoice-reminders/route.ts", "utf8");

// 14 December 2026 is a Monday.
const TODAY = "2026-12-14";

test("last week is the seven days before today, midnight to midnight", () => {
  const range = recapRange(TODAY);
  assert.equal(range.from, "2026-12-07");
  assert.equal(range.to, "2026-12-13");
  assert.equal(range.weekStart, "2026-12-07");
  assert.equal(range.words, "7 to 13 December");
  assert.equal(shiftDays("2026-12-13", 1).slice(0, 10), "2026-12-14");
  assert.equal(rangeWords("2026-11-29", "2026-12-05"), "29 November to 5 December");
  assert.equal(weekday(TODAY), 0);
  assert.equal(weekStartOf(TODAY), TODAY);
});

test("the send waits for Monday at 8 in the business morning", () => {
  assert.equal(recapDue({ isMonday: true, localHour: 8 }), true);
  assert.equal(recapDue({ isMonday: true, localHour: 17 }), true);
  assert.equal(recapDue({ isMonday: true, localHour: 7 }), false);
  assert.equal(recapDue({ isMonday: false, localHour: 9 }), false);
  // The sender reads the business day and hour before it asks this rule.
  assert.ok(sender.includes("dateInZone(now, timeZone)"));
  assert.ok(sender.includes("weekday(today) === 0"));
});

test("one week sends once, and a refused send keeps the week open", () => {
  assert.equal(recapAlreadySent(null, "2026-12-07"), false);
  assert.equal(recapAlreadySent("2026-12-07", "2026-12-07"), true);
  assert.equal(recapAlreadySent("2026-12-14", "2026-12-07"), true);
  assert.equal(recapAlreadySent("2026-11-30", "2026-12-07"), false);
  // The claim is a conditional update, so a second run cannot take the week.
  assert.ok(reader.includes("last_recap_week.is.null,last_recap_week.lt."));
  assert.ok(reader.includes('eq("recap_enabled", true)'));
  // The migration adds the switch and the stored Monday.
  assert.ok(migration.includes("recap_enabled boolean not null default true"));
  assert.ok(migration.includes("last_recap_week date"));
});

test("a paused or capped send gives the week back and logs the reason", () => {
  assert.ok(sender.includes("releaseRecapWeek(admin, business.id, range.weekStart)"));
  assert.ok(sender.includes("mailFailureLine(sent.message)"));
  assert.ok(sender.includes("logHealthEvent("));
  // Paused, plan and day caps, and a missing sender are the shared sender's job.
  assert.ok(sender.includes("sendMail("));
  assert.ok(sender.includes('reason: RECAP_REASON'));
  assert.ok(sender.includes('"recap" as MailSendReason'));
  // The claim goes after the business is known, and the release runs only on a refusal.
  assert.ok(sender.indexOf("claimRecapWeek(") < sender.indexOf("sendMail("));
});

test("the email carries every number, the range in words and one link", () => {
  const copy = {
    businessName: "Northline Studio",
    rangeWords: "7 to 13 December",
    numbers: {
      newLeads: 4,
      quotesSent: 3,
      quotesAccepted: 2,
      acceptedValueCents: 120000,
      moneyPaidCents: 90000,
      stillOwedCents: 240000,
      lateCount: 2,
      lateCents: 50000,
      tasksDue: 5,
    },
    money: (cents) => `$${(cents / 100).toFixed(0)}`,
    link: "https://app.example.com/reports",
  };
  const body = recapMailBody(copy);
  assert.match(body, /^Here is your week at Northline Studio, 7 to 13 December\./);
  assert.match(body, /New leads: 4/);
  assert.match(body, /Quotes sent: 3/);
  assert.match(body, /Quotes accepted: 2 \(\$1200\)/);
  assert.match(body, /Money paid: \$900/);
  assert.match(body, /Still owed now: \$2400/);
  assert.match(body, /Late invoices: 2 invoices, \$500/);
  assert.match(body, /Tasks due in the next 7 days: 5/);
  assert.match(body, /Open Reports: https:\/\/app\.example\.com\/reports/);
  const html = recapMailHtml(copy);
  assert.match(html, /<strong>New leads:<\/strong> 4/);
  assert.equal((html.match(/<a /g) ?? []).length, 1);
});

test("the numbers come from the page rules, and the route is the daily one", () => {
  assert.ok(reader.includes('.in("lifecycle", ["lead", "later"])'));
  assert.ok(reader.includes('quote.status !== "accepted"'));
  assert.ok(reader.includes("quoteTotalCents("));
  assert.ok(reader.includes('.gte("paid_on", from)'));
  assert.ok(reader.includes("getReportOwed(admin, business.id"));
  assert.ok(reader.includes('eq("status", "open")'));
  assert.ok(route.includes("sendWeeklyRecaps(admin, { from })"));
  // No new cron entry: the daily invoice-reminders route carries the recap.
  assert.equal(readFileSync("vercel.json", "utf8").includes("weekly-recap"), false);
});
