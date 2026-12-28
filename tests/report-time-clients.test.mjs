import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  TIME_BY_CLIENT_COPY,
  TIME_BY_CLIENT_DAYS,
  TIME_BY_CLIENT_ROWS,
  sharePercent,
  timeByClient,
  timeByClientLine,
} from "../lib/report-time-clients.ts";
import { hoursText } from "../lib/invoice-time.ts";

const reader = readFileSync("lib/db/reports-time-clients.ts", "utf8");
const page = readFileSync("app/(client)/reports/page.tsx", "utf8");
const card = readFileSync("components/client/reports/TimeByClientCard.tsx", "utf8");

const window = { from: "2026-11-29", to: "2026-12-28" };
const entry = (name, minutes, id = name.toLowerCase()) => ({
  minutes,
  contactId: id,
  contactName: name,
  companyId: null,
  companyName: null,
});

test("the rows are clients, biggest hours first, with a share", () => {
  const data = timeByClient(
    [entry("Ana", 60), entry("Ben", 180), entry("Ana", 60)],
    window,
  );
  assert.equal(data.totalMinutes, 300);
  assert.equal(data.clientCount, 2);
  assert.deepEqual(
    data.rows.map((row) => [row.name, row.minutes, row.sharePercent]),
    [
      ["Ben", 180, 60],
      ["Ana", 120, 40],
    ],
  );
  assert.equal(data.rows[0].href, "/contacts/ben");
  assert.equal(data.otherCount, 0);
  assert.equal(sharePercent(0, 0), 0);
  assert.equal(sharePercent(1, 3), 33);
});

test("more than eight clients fold into Everything else", () => {
  const many = Array.from({ length: 11 }, (_, index) =>
    entry(`Client ${String(index + 1).padStart(2, "0")}`, (11 - index) * 30),
  );
  const data = timeByClient(many, window);
  assert.equal(data.clientCount, 11);
  assert.equal(data.rows.length, TIME_BY_CLIENT_ROWS);
  assert.equal(data.otherCount, 3);
  assert.equal(data.otherMinutes, 3 * 30 + 2 * 30 + 1 * 30);
  assert.ok(data.otherSharePercent > 0);
  assert.equal(TIME_BY_CLIENT_COPY.everythingElse, "Everything else");
  // The nine biggest are not hidden: eight rows plus the folded row.
  assert.equal(data.rows[0].name, "Client 01");
  assert.equal(data.rows[7].name, "Client 08");
});

test("an entry takes its company when it has no person, and no client reads plainly", () => {
  const data = timeByClient(
    [
      { ...entry("Ana", 30), contactId: null, contactName: null, companyId: "co-1", companyName: "Cruz Studio" },
      { minutes: 30, contactId: null, contactName: null, companyId: null, companyName: null },
    ],
    window,
  );
  assert.deepEqual(
    data.rows.map((row) => [row.name, row.href]),
    [
      ["Cruz Studio", "/companies/co-1"],
      [TIME_BY_CLIENT_COPY.noClient, "/contacts"],
    ],
  );
  // Running timers carry no minutes and never reach a row.
  const none = timeByClient([{ ...entry("Ana", 0) }], window);
  assert.equal(none.totalMinutes, 0);
  assert.equal(none.rows.length, 0);
});

test("one line says the hours and the clients, or that nothing was tracked", () => {
  assert.equal(timeByClientLine({ totalMinutes: 0, clientCount: 0 }), "No time tracked in the last 30 days.");
  assert.equal(
    timeByClientLine({ totalMinutes: 300, clientCount: 2 }),
    "5.00 hours across 2 clients.",
  );
  assert.equal(
    timeByClientLine({ totalMinutes: 90, clientCount: 1 }),
    "1.50 hours across 1 client.",
  );
  // The hours words are the ones the other pages use.
  assert.equal(hoursText(300), "5.00");
  assert.equal(TIME_BY_CLIENT_DAYS, 30);
});

test("the block reads tracked time once and opens the client on a press", () => {
  // One bounded read over the window, with the client on each entry.
  assert.equal(reader.split('from("time_entries")').length - 1, 1);
  assert.ok(reader.includes('.gte("spent_on", window.from)'));
  assert.ok(reader.includes('.lte("spent_on", window.to)'));
  assert.ok(reader.includes('contact:contacts(id, name)'));
  assert.ok(reader.includes('company:companies(id, name)'));
  assert.equal(reader.includes("for (const"), false);

  // Reports shows it on the Time view for the last 30 days, with no chart.
  assert.ok(page.includes("getTimeByClient(supabase, tenant.id"));
  assert.ok(page.includes("addDays(today, -(TIME_BY_CLIENT_DAYS - 1))"));
  assert.ok(page.includes("<TimeByClientCard data={timeByClientResult.data} />"));
  assert.equal(page.includes("recharts"), false);

  // A row is a link with a full-height target.
  assert.ok(card.includes("<Link"));
  assert.ok(card.includes("min-h-11"));
  assert.ok(card.includes("hoursText(row.minutes)"));
  assert.ok(card.includes("row.sharePercent"));
});
