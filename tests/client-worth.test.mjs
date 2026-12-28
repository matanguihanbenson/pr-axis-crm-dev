import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  CLIENT_WORTH_COPY,
  CLIENT_WORTH_DAYS,
  CLIENT_WORTH_ROWS,
  clientWorthBlock,
  clientWorthValueCents,
  clientWorthVerdict,
  clientWorthWord,
} from "../lib/client-worth.ts";
import { groupClientTime } from "../lib/report-time-clients.ts";

const window = { from: "2026-09-30", to: "2026-12-28" };
const client = (name, paidCents, minutes, rateCents = 4500) => ({
  contactId: name.toLowerCase(),
  name,
  href: `/contacts/${name.toLowerCase()}`,
  paidCents,
  minutes,
  rateCents,
});

test("Good, Thin and Underwater follow the 20% rule", () => {
  assert.equal(clientWorthVerdict(240000, 6000), "good");
  assert.equal(clientWorthVerdict(90000, 36000), "good");
  assert.equal(clientWorthVerdict(60000, 6000), "good");
  // Inside 20% either way.
  assert.equal(clientWorthVerdict(10000, 10000), "thin");
  assert.equal(clientWorthVerdict(11000, 10000), "thin");
  assert.equal(clientWorthVerdict(9000, 10000), "thin");
  // Outside it.
  assert.equal(clientWorthVerdict(7000, 10000), "underwater");
  assert.equal(clientWorthVerdict(0, 10000), "underwater");
  assert.equal(clientWorthWord("good"), "Good");
  assert.equal(clientWorthWord("thin"), "Thin");
  assert.equal(clientWorthWord("underwater"), "Underwater");
  assert.equal(clientWorthWord(null), null);
  assert.equal(CLIENT_WORTH_DAYS, 90);
});

test("a client's time is valued at its rate, and Left can go below zero", () => {
  const data = clientWorthBlock(
    [client("Ana", 240000, 3600, 6000), client("Ben", 90000, 480)],
    window,
    "USD",
  );
  const ana = data.rows.find((row) => row.name === "Ana");
  const ben = data.rows.find((row) => row.name === "Ben");
  assert.equal(ana.paidCents, 240000);
  assert.equal(ana.timeValueCents, 360000);
  assert.equal(ana.leftCents, -120000);
  assert.equal(ana.verdict, "underwater");
  assert.equal(ben.timeValueCents, 36000);
  assert.equal(ben.leftCents, 54000);
  assert.equal(ben.verdict, "good");
  // Sorted by Left, best first: Ben is worth more than Ana.
  assert.deepEqual(
    data.rows.map((row) => row.name),
    ["Ben", "Ana"],
  );
  assert.equal(
    CLIENT_WORTH_COPY.description.includes("last 90 days"),
    true,
  );
});

test("a client with no rate reads No rate and sorts after the others", () => {
  const data = clientWorthBlock(
    [client("Ana", 10000, 600, null), client("Ben", 0, 60)],
    window,
    "USD",
  );
  assert.deepEqual(
    data.rows.map((row) => [row.name, row.timeValueCents, row.leftCents, row.verdict]),
    [
      ["Ben", 4500, -4500, "underwater"],
      ["Ana", null, null, null],
    ],
  );
  assert.equal(CLIENT_WORTH_COPY.noRate, "No rate");

  // A client that paid but logged no time has no time value either.
  const paidOnly = clientWorthBlock([client("Cara", 5000, 0, null)], window, "USD");
  assert.equal(paidOnly.rows[0].timeValueCents, null);
  assert.equal(paidOnly.rows[0].leftCents, null);
});

test("eight rows show, then Everything else keeps its own sums", () => {
  const many = Array.from({ length: 11 }, (_, index) =>
    client(`Client ${String(index + 1).padStart(2, "0")}`, (11 - index) * 10000, (11 - index) * 60),
  );
  const data = clientWorthBlock(many, window, "USD");
  assert.equal(data.rows.length, CLIENT_WORTH_ROWS);
  assert.equal(data.otherCount, 3);
  assert.ok(data.other);
  assert.equal(data.other.name, "Everything else");
  assert.equal(data.other.paidCents, 30000 + 20000 + 10000);
  assert.equal(data.other.minutes, 360);
  assert.equal(clientWorthValueCents(360, 4500), 27000);
});

test("the block is fed by two bounded reads and no read per row", () => {
  const reader = readFileSync("lib/db/client-worth.ts", "utf8");
  const page = readFileSync("app/(client)/reports/page.tsx", "utf8");
  const cardSource = readFileSync("components/client/reports/ClientWorthCard.tsx", "utf8");

  assert.equal(reader.split('from("time_entries")').length - 1, 1);
  assert.equal(reader.split('from("customer_invoice_payments")').length - 1, 1);
  assert.ok(reader.includes("Promise.all(["));
  assert.ok(reader.includes("groupClientTime"));
  assert.ok(reader.includes("contact:contacts(id, name, hourly_rate_cents)"));
  assert.equal(/for \(const .* of .*\) \{\s*const .* = await/.test(reader), false);

  assert.ok(page.includes("getClientWorth("));
  assert.ok(page.includes("addDays(today, -(CLIENT_WORTH_DAYS - 1))"));
  assert.ok(page.includes("<ClientWorthCard data={clientWorthResult.data} />"));
  // It sits in the Clients view, under the clients block.
  assert.ok(
    page.indexOf("<ClientsTab") < page.indexOf("<ClientWorthCard data={clientWorthResult.data} />"),
  );
  // No chart library.
  assert.equal(page.includes("recharts"), false);

  assert.ok(cardSource.includes("invoiceMoneyWords"));
  assert.ok(cardSource.includes("CLIENT_WORTH_COPY.noRate"));
  assert.ok(cardSource.includes("min-h-11"));
  assert.ok(cardSource.includes("<Link"));
});

test("the grouped time keeps every client with its own rate", () => {
  const grouped = groupClientTime([
    { minutes: 60, contactId: "a", contactName: "Ana", contactRateCents: 6000, companyId: null, companyName: null },
    { minutes: 30, contactId: "a", contactName: "Ana", contactRateCents: 6000, companyId: null, companyName: null },
    { minutes: 60, contactId: "b", contactName: "Ben", companyId: null, companyName: null },
  ]);
  assert.deepEqual(
    grouped.map((row) => [row.name, row.minutes, row.ownRate]).sort(),
    [
      ["Ana", 90, 6000],
      ["Ben", 60, null],
    ],
  );
});
