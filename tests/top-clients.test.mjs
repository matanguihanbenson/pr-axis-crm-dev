import { test } from "bun:test";
import assert from "node:assert/strict";
import { TOP_CLIENTS, buildTopClients, topClientSentence, topClientsWhen } from "@/lib/top-clients";

function pay(contactId, name, amountCents, extra = {}) {
  return {
    contactId,
    companyId: null,
    clientName: name,
    paidOn: "2026-12-08",
    dueDate: "2026-12-01",
    amountCents,
    currency: "PHP",
    ...extra,
  };
}

test("rows are largest first with floored shares and a link per client", () => {
  const facts = buildTopClients([
    pay("a", "Ana Studio", 60000),
    pay("a", "Ana Studio", 60000),
    pay(null, "Ben Reyes", 100000, { companyId: "c1" }),
    pay("d", "Cara Lim", 84000),
  ]);
  assert.equal(facts.empty, false);
  assert.equal(facts.totalCents, 304000);
  assert.deepEqual(
    facts.rows.map((row) => [row.name, row.amountCents, row.sharePercent, row.href]),
    [
      ["Ana Studio", 120000, 39, "/contacts/a"],
      ["Ben Reyes", 100000, 32, "/companies/c1"],
      ["Cara Lim", 84000, 27, "/contacts/d"],
    ],
  );
});

test("at most five rows, then the plain count of the rest", () => {
  const facts = buildTopClients(
    ["a", "b", "c", "d", "e", "f", "g", "h", "i"].map((id, index) =>
      pay(id, `Client ${id}`, (9 - index) * 1000),
    ),
  );
  assert.equal(facts.rows.length, 5);
  assert.equal(facts.more, 4);
  assert.equal(TOP_CLIENTS.more(facts.more), "4 more clients.");
  assert.equal(TOP_CLIENTS.more(1), "1 more client.");
});

test("shares count named clients only and nameless payments are left out", () => {
  const facts = buildTopClients([pay("a", "Ana Studio", 500), pay(null, "  ", 9000)]);
  assert.equal(facts.totalCents, 500);
  assert.equal(facts.rows[0].sharePercent, 100);
});

test("a payer with no contact or company has a row but no link", () => {
  const facts = buildTopClients([pay(null, "Walk in", 500)]);
  assert.equal(facts.rows[0].name, "Walk in");
  assert.equal(facts.rows[0].href, null);
});

test("the sentence names the top client, and the half line only above half", () => {
  const most = buildTopClients([
    pay("a", "Ana Studio", 40000),
    pay("b", "Ben", 50000),
    pay("c", "Cara", 10000),
  ]);
  assert.equal(
    topClientSentence(most, "PHP", "this year"),
    "Ben brought in the most, ₱500.00 of ₱1,000.00.",
  );
  const half = buildTopClients([pay("a", "Ana Studio", 160000), pay("b", "Ben", 156000)]);
  assert.equal(
    topClientSentence(half, "PHP", "this year"),
    "Ana Studio brought in more than half your money this year, ₱1,600.00 of ₱3,160.00.",
  );
  const exactHalf = buildTopClients([pay("a", "Ana Studio", 100), pay("b", "Ben", 100)]);
  assert.equal(
    topClientSentence(exactHalf, "PHP", "this year"),
    "Ana Studio brought in the most, ₱1.00 of ₱2.00.",
  );
});

test("empty, one client and the range words", () => {
  const empty = buildTopClients([]);
  assert.equal(empty.empty, true);
  assert.equal(TOP_CLIENTS.empty("this year"), "No money has come in this year.");
  assert.equal(topClientSentence(empty, "PHP", "this year"), null);

  const one = buildTopClients([pay("a", "Ana Studio", 120000)]);
  assert.equal(one.oneClient, true);
  assert.equal(
    TOP_CLIENTS.oneClient("this year"),
    "All of your money came from one client this year.",
  );

  assert.equal(topClientsWhen("this-year"), "this year");
  assert.equal(topClientsWhen("this-month"), "this month");
  assert.equal(topClientsWhen("last-month"), "last month");
  assert.equal(topClientsWhen("this-quarter"), "this quarter");
});
