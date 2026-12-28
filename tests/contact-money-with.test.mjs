import { test } from "bun:test";
import assert from "node:assert/strict";
import {
  MONEY_WITH,
  buildMoneyWith,
  moneyWithAmounts,
  moneyWithSentence,
  paymentDayWords,
} from "@/lib/contact-money-with";

function invoice(state, dueDate, totalCents, payments = []) {
  return { state, dueDate, totalCents, payments };
}

function payment(amountCents, paidOn, refundedAt = null) {
  return { amountCents, paidOn, refundedAt };
}

test("a refunded payment is not received money and is not a last payment", () => {
  const facts = buildMoneyWith(
    [
      invoice("sent", "2026-11-01", 800000, [
        payment(800000, "2026-12-20", "2026-12-23"),
      ]),
    ],
    { today: "2026-12-29", receivedThisYearCents: 0 },
  );
  assert.equal(facts.receivedThisYearCents, 0);
  assert.equal(facts.owedCents, 800000, "the refunded money leaves the balance");
  assert.equal(facts.lastPayment, null);
});

test("a paid invoice with no payment row does not count as arrived money", () => {
  const facts = buildMoneyWith([invoice("paid", "2026-10-01", 1200000)], {
    today: "2026-12-29",
    receivedThisYearCents: 1200000,
  });
  assert.equal(facts.receivedThisYearCents, 1200000, "the read supplies arrived money");
  assert.equal(facts.lastPayment, null, "no payment row, no last payment");
  assert.equal(facts.paidInvoiceCount, 1);
});

test("the balance, the oldest late day and the late count come from sent invoices", () => {
  const facts = buildMoneyWith(
    [
      invoice("sent", "2026-10-16", 800000),
      invoice("sent", "2026-12-10", 500000, [payment(100000, "2026-12-01")]),
      invoice("paid", "2026-11-01", 200000, [payment(200000, "2026-11-01")]),
      invoice("draft", "2026-12-01", 900000),
    ],
    { today: "2026-12-29", receivedThisYearCents: 300000 },
  );
  assert.equal(facts.owedCents, 800000 + 400000);
  assert.equal(facts.lateCount, 2);
  assert.equal(facts.oldestDaysLate, 74);
  assert.equal(facts.paidInvoiceCount, 1);
  assert.deepEqual(facts.lastPayment, { amountCents: 100000, paidOn: "2026-12-01" });
});

test("the last payment is the newest arrived payment on or before today", () => {
  const facts = buildMoneyWith(
    [
      invoice("paid", "2026-10-01", 1200000, [
        payment(1200000, "2026-10-19"),
        payment(50000, "2026-12-01", "2026-12-02"),
        payment(100000, "2026-12-19"),
        payment(1000, "2027-01-05"),
      ]),
    ],
    { today: "2026-12-29", receivedThisYearCents: 1300000 },
  );
  assert.deepEqual(facts.lastPayment, { amountCents: 100000, paidOn: "2026-12-19" });
});

test("the sentence uses the contact name and covers each state", () => {
  const paid = buildMoneyWith([invoice("paid", "2026-10-01", 1200000)], {
    today: "2026-12-29",
    receivedThisYearCents: 1200000,
  });
  assert.equal(moneyWithSentence("Ana Studio", paid), "Ana Studio has paid on time every time.");

  const lateOne = buildMoneyWith([invoice("sent", "2026-10-16", 800000)], {
    today: "2026-12-29",
    receivedThisYearCents: 0,
  });
  assert.equal(moneyWithSentence("Ana Studio", lateOne), "Ana Studio is 74 days late on one invoice.");

  const lateMany = buildMoneyWith(
    [invoice("sent", "2026-10-16", 100000), invoice("sent", "2026-12-10", 100000)],
    { today: "2026-12-29", receivedThisYearCents: 0 },
  );
  assert.equal(
    moneyWithSentence("Ana Studio", lateMany),
    "Ana Studio has 2 invoices late, the oldest 74 days.",
  );

  const none = buildMoneyWith([], { today: "2026-12-29", receivedThisYearCents: 0 });
  assert.equal(moneyWithSentence("Ana Studio", none), "Ana Studio has not been invoiced yet.");

  const draftOnly = buildMoneyWith([invoice("draft", "2026-12-01", 500000)], {
    today: "2026-12-29",
    receivedThisYearCents: 0,
  });
  assert.equal(
    moneyWithSentence("Ana Studio", draftOnly),
    "Ana Studio has not been invoiced yet.",
    "a draft says nothing about late or paid",
  );
});

test("the card lines read as asked, in the business currency", () => {
  const facts = buildMoneyWith(
    [invoice("sent", "2026-10-16", 800000, [payment(1200000, "2026-12-19")])],
    { today: "2026-12-29", receivedThisYearCents: 12000000 },
  );
  const amounts = moneyWithAmounts(facts, "PHP");
  assert.equal(amounts.received, "₱120,000.00");
  assert.equal(amounts.owed, "₱0.00");
  assert.equal(amounts.lastPayment, "Last payment: ₱12,000.00 on 19 December");
  assert.equal(MONEY_WITH.receivedYear, "received this year");
  assert.equal(MONEY_WITH.owedNow, "owed now");
  assert.equal(MONEY_WITH.oldest(74), "Oldest: 74 days late");
  assert.equal(MONEY_WITH.oldest(1), "Oldest: 1 day late");
  assert.equal(MONEY_WITH.title("Ana Studio"), "Money with Ana Studio");
});

test("a day reads as the day and the month, with no year", () => {
  assert.equal(paymentDayWords("2026-12-19"), "19 December");
  assert.equal(paymentDayWords("2026-01-02"), "2 January");
  assert.equal(paymentDayWords("bad"), "bad");
});
