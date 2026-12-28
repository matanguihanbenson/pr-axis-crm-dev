import { test } from "bun:test";
import assert from "node:assert/strict";

const { PAYMENT_CONTACT_FILTER, parsePaymentContact, paymentListHref } = await import(
  "@/lib/payment-list"
);
const { paymentViewHref } = await import("@/lib/payments-views");

const ID = "3f6c2d1e-5b4a-4c8d-9e0f-1a2b3c4d5e6f";

test("the contact filter takes only a full client id", () => {
  assert.equal(parsePaymentContact(ID), ID);
  assert.equal(parsePaymentContact(` ${ID} `), ID);
  assert.equal(parsePaymentContact("ana-studio"), "");
  assert.equal(parsePaymentContact(""), "");
  assert.equal(parsePaymentContact(undefined), "");
  assert.equal(parsePaymentContact(42), "");
});

test("the payments link keeps the client and the words together", () => {
  const href = paymentListHref({ query: "rent", contactId: ID, page: 2 });
  const params = new URL(href, "http://x").searchParams;
  assert.equal(params.get("q"), "rent");
  assert.equal(params.get("contact"), ID);
  assert.equal(params.get("page"), "2");
});

test("a bad client id never reaches the URL", () => {
  assert.equal(paymentListHref({ contactId: "ana" }), "/payments");
});

test("the view switcher keeps the client filter", () => {
  const params = new URL(paymentViewHref({ view: "this-month", contactId: ID }), "http://x")
    .searchParams;
  assert.equal(params.get("contact"), ID);
  assert.equal(params.get("range"), "month");
});

test("the filtered line names the client and offers the way back", () => {
  assert.equal(PAYMENT_CONTACT_FILTER.line("Ana Studio"), "Showing payments from Ana Studio.");
  assert.equal(PAYMENT_CONTACT_FILTER.showAll, "Show all payments");
  const cleared = paymentListHref({ query: "rent" });
  assert.equal(cleared, "/payments?q=rent");
});
