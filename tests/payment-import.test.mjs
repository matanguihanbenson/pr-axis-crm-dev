import { test } from "bun:test";
import assert from "node:assert/strict";
import {
  importAmountCents,
  importDay,
  matchImportRows,
  proposeInvoice,
  readPaymentImport,
} from "@/lib/payment-import";
import { IMPORT_ROW_LIMIT } from "@/lib/contact-import";

test("a day reads as ISO, day first or month first when the day is over 12", () => {
  assert.equal(importDay("2026-11-12"), "2026-11-12");
  assert.equal(importDay("12/11/2026"), "2026-11-12", "day first");
  assert.equal(importDay("11/25/2026"), "2026-11-25", "only the first number can be the month");
  assert.equal(importDay("nonsense"), null);
  assert.equal(importDay("31/02/2026"), null, "a day that does not exist is not a day");
});

test("money with a symbol or commas reads, and a zero or a minus amount does not", () => {
  assert.equal(importAmountCents("₱1,234.56"), 123456);
  assert.equal(importAmountCents("$ 900"), 90000);
  assert.equal(importAmountCents("0"), null);
  assert.equal(importAmountCents("(50.00)"), null);
  assert.equal(importAmountCents("abc"), null);
});

test("the file needs a date, an amount and who paid", () => {
  const rows = [
    "Date,Amount,Description,Reference",
    "2026-11-12,8000,Ana Cruz,INV-0007",
    "not a day,900,Ben Reyes,",
    "2026-11-14,0,Cara Lim,",
  ].join("\n");
  const read = readPaymentImport(rows, IMPORT_ROW_LIMIT);
  assert.equal(read.ok, true);
  assert.equal(read.rows.length, 3);
  assert.equal(read.rows[0].day, "2026-11-12");
  assert.equal(read.rows[0].amountCents, 800000);
  assert.equal(read.rows[1].problem, "The day is not a date we can read.");
  assert.equal(read.rows[2].problem, "The amount is not money we can read.");
});

test("a file without the needed columns says what is missing", () => {
  const noDate = readPaymentImport("Client,Amount\nAna,800", IMPORT_ROW_LIMIT);
  assert.equal(noDate.ok, false);
  assert.match(noDate.error, /date column/);

  const noAmount = readPaymentImport("Date,Client\n2026-11-12,Ana", IMPORT_ROW_LIMIT);
  assert.equal(noAmount.ok, false);
  assert.match(noAmount.error, /amount column/);

  const noWho = readPaymentImport("Date,Amount\n2026-11-12,800", IMPORT_ROW_LIMIT);
  assert.equal(noWho.ok, false);
  assert.match(noWho.error, /who paid/);

  const blank = readPaymentImport("", IMPORT_ROW_LIMIT);
  assert.equal(blank.ok, false);
});

const invoices = [
  {
    id: "inv-old",
    number: "INV-0003",
    clientName: "Ana Cruz",
    currency: "PHP",
    owedCents: 900000,
    issueDate: "2026-10-01",
  },
  {
    id: "inv-new",
    number: "INV-0009",
    clientName: "Ana Cruz",
    currency: "PHP",
    owedCents: 900000,
    issueDate: "2026-11-01",
  },
  {
    id: "inv-ben",
    number: "INV-0011",
    clientName: "Ben Reyes",
    currency: "PHP",
    owedCents: 50000,
    issueDate: "2026-11-02",
  },
];

test("the same client pays the oldest owed invoice that can hold the money", () => {
  assert.equal(proposeInvoice({ amountCents: 800000, who: "Ana Cruz", reference: null }, invoices), "inv-old");
  assert.equal(proposeInvoice({ amountCents: 80000, who: "Ana Cruz", reference: null }, invoices), "inv-old");
  assert.equal(
    proposeInvoice({ amountCents: 40000, who: "", reference: "Ref INV-0011" }, invoices),
    "inv-ben",
    "an invoice number in the reference finds the invoice",
  );
});

test("an amount bigger than what is owed and an unknown name match nothing", () => {
  assert.equal(
    proposeInvoice({ amountCents: 60000, who: "Ben Reyes", reference: null }, invoices),
    null,
    "a deposit above the balance is not proposed",
  );
  assert.equal(proposeInvoice({ amountCents: 800000, who: "Zoe Park", reference: null }, invoices), null);
});

test("matching fills the table and leaves a problem row alone", () => {
  const read = readPaymentImport(
    "Date,Amount,Client\n2026-11-12,8000,Ana Cruz\nbad,900,Ben Reyes",
    IMPORT_ROW_LIMIT,
  );
  assert.equal(read.ok, true);
  const matched = matchImportRows(read.rows, invoices);
  assert.equal(matched[0].invoiceId, "inv-old");
  assert.equal(matched[1].invoiceId, null);
  assert.ok(matched[1].problem);
});
