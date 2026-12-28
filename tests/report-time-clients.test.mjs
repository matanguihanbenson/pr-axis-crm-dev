import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  TIME_BY_CLIENT_COPY,
  TIME_BY_CLIENT_DAYS,
  TIME_BY_CLIENT_ROWS,
  hourValueCents,
  hourValueWords,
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
  assert.ok(reader.includes("contact:contacts(id, name, hourly_rate_cents)"));
  assert.ok(reader.includes('company:companies(id, name)'));
  assert.equal(reader.includes("for (const"), false);

  // Reports shows it on the Time view for the last 30 days, with no chart.
  assert.ok(page.includes("getTimeByClient("));
  assert.ok(page.includes("addDays(today, -(TIME_BY_CLIENT_DAYS - 1))"));
  assert.ok(page.includes("<TimeByClientCard data={timeByClientResult.data} />"));
  assert.equal(page.includes("recharts"), false);

  // A row is a link with a full-height target.
  assert.ok(card.includes("<Link"));
  assert.ok(card.includes("min-h-11"));
  assert.ok(card.includes("hoursText(row.minutes)"));
  assert.ok(card.includes("row.sharePercent"));
});

test("a business rate puts a value on each row, and an empty rate stays quiet", () => {
  const entries = [entry("Ana", 60), entry("Ben", 240)];
  const rated = timeByClient(entries, window, { hourlyRateCents: 4500, currency: "USD" });
  assert.equal(rated.hourlyRateCents, 4500);
  assert.equal(rated.valueCents, 22500);
  assert.deepEqual(
    rated.rows.map((row) => [row.name, row.valueCents]),
    [
      ["Ben", 18000],
      ["Ana", 4500],
    ],
  );
  assert.equal(
    timeByClientLine({
      totalMinutes: rated.totalMinutes,
      clientCount: rated.clientCount,
      valueCents: rated.valueCents,
      currency: rated.currency,
    }),
    "5.00 hours across 2 clients, $225.00.",
  );
  assert.equal(hourValueCents(90, 4500), 6750);
  assert.equal(hourValueWords(22500, "USD"), "$225.00");
  assert.equal(hourValueWords(6750, "USD"), "$67.50");

  // Without a rate every value is null and the line reads as it did before.
  const plain = timeByClient(entries, window);
  assert.equal(plain.hourlyRateCents, null);
  assert.equal(plain.valueCents, null);
  assert.ok(plain.rows.every((row) => row.valueCents === null));
  assert.equal(
    timeByClientLine({ totalMinutes: 300, clientCount: 2 }),
    "5.00 hours across 2 clients.",
  );

  // The card shows the value column only when the rate is set, and the page
  // passes the business rate and currency into the same read.
  assert.ok(card.includes("const showsValue = data.valueCents !== null;"));
  assert.ok(card.includes("valueWords(row.valueCents)"));
  assert.ok(card.includes("TIME_BY_CLIENT_COPY.value"));
  assert.ok(page.includes("hourlyRateCents: tenant.hourly_rate_cents ?? null"));
  assert.ok(page.includes("currency: tenant.currency_code ?? null"));
});

test("a client's own rate wins, and the business rate covers the rest", () => {
  const withRate = (name, minutes, rate) => ({
    ...entry(name, minutes),
    contactRateCents: rate,
  });
  const entries = [withRate("Ana", 60, 6000), withRate("Ben", 60, null)];

  const both = timeByClient(entries, window, { hourlyRateCents: 4500, currency: "USD" });
  assert.deepEqual(
    both.rows.map((row) => [row.name, row.valueCents, row.ownRate]),
    [
      ["Ana", 6000, true],
      ["Ben", 4500, false],
    ],
  );
  assert.equal(both.valueCents, 10500);
  assert.equal(both.ownRateCount, 1);
  assert.equal(TIME_BY_CLIENT_COPY.ownRateOne, "One client is valued at its own rate.");
  assert.equal(TIME_BY_CLIENT_COPY.ownRateMany(2), "2 clients are valued at their own rates.");

  // No business rate: the client with its own rate still shows a value.
  const clientOnly = timeByClient(entries, window, { currency: "USD" });
  assert.deepEqual(
    clientOnly.rows.map((row) => [row.name, row.valueCents]),
    [
      ["Ana", 6000],
      ["Ben", null],
    ],
  );
  assert.equal(clientOnly.valueCents, 6000);

  // Neither rate: no value at all, and no own-rate line.
  const quiet = timeByClient([entry("Ana", 60), entry("Ben", 60)], window);
  assert.equal(quiet.valueCents, null);
  assert.ok(quiet.rows.every((row) => row.valueCents === null));
  assert.equal(quiet.ownRateCount, 0);

  // The card shows the own-rate line only when a client has one.
  assert.ok(card.includes("data.ownRateCount > 0"));
  assert.ok(card.includes("TIME_BY_CLIENT_COPY.ownRateOne"));
  assert.ok(card.includes("data.ownRateCount === 1"));
  // The one read carries the client's rate, and still reads once.
  assert.ok(reader.includes("contact:contacts(id, name, hourly_rate_cents)"));
  assert.equal(reader.split('from("time_entries")').length - 1, 1);
});
