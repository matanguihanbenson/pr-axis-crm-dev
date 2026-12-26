import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import {
  PAYMENT_ORDERS,
  PAYMENT_ORDER_LABEL,
  PAYMENT_VIEWS,
  PAYMENT_VIEW_EMPTY,
  PAYMENT_VIEW_LABEL,
  clientPaymentsWords,
  paymentOrder,
  paymentOtherCurrencyWords,
  paymentView,
  paymentViewCountWords,
  paymentViewHref,
} from "@/lib/payments-views";

describe("the payments filters", () => {
  test("keeps four views and two orders", () => {
    expect([...PAYMENT_VIEWS]).toEqual(["all", "this-month", "last-month", "by-client"]);
    expect(PAYMENT_VIEW_LABEL["by-client"]).toBe("By client");
    expect([...PAYMENT_ORDERS]).toEqual(["newest", "biggest"]);
    expect(PAYMENT_ORDER_LABEL.biggest).toBe("Biggest first");
    expect(paymentView(null, "month")).toBe("this-month");
    expect(paymentView("last-month", null)).toBe("last-month");
    expect(paymentView("by-client", null)).toBe("by-client");
    expect(paymentOrder("biggest")).toBe("biggest");
    expect(paymentOrder("junk")).toBe("newest");
    for (const view of PAYMENT_VIEWS) expect(PAYMENT_VIEW_EMPTY[view].length).toBeGreaterThan(0);
  });

  test("keeps the search word and the choices in the address", () => {
    expect(paymentViewHref({ q: "acme", view: "this-month", order: "biggest" })).toBe(
      "/payments?q=acme&range=month&order=biggest",
    );
    expect(paymentViewHref({ view: "by-client" })).toBe("/payments?view=by-client");
    expect(paymentViewHref({ view: "all", order: "newest" })).toBe("/payments");
  });

  test("writes the count line and the client line", () => {
    expect(paymentViewCountWords({ count: 18, moneyWords: "$6,400", view: "this-month" })).toBe(
      "18 payments, $6,400 received in this month.",
    );
    expect(paymentViewCountWords({ count: 1, moneyWords: "$40", view: "last-month" })).toBe(
      "1 payment, $40 received last month.",
    );
    expect(clientPaymentsWords(4, "$1,200")).toBe("4 payments, $1,200");
    expect(paymentOtherCurrencyWords(["EUR"])).toBe("Invoices in EUR are not counted.");
    expect(paymentOtherCurrencyWords([])).toBeNull();
  });

  test("the page wires the readers and the controls", () => {
    const page = readFileSync("app/(client)/payments/page.tsx", "utf8");
    expect(page).toContain("readPaymentsBiggest(");
    expect(page).toContain("readPaymentsByClient(");
    expect(page.match(/readPaymentsBiggest\(/g)?.length).toBe(1);
    expect(page.match(/readPaymentsByClient\(/g)?.length).toBe(1);
    expect(page).toContain("PAYMENT_VIEWS.map");
    expect(page).toContain("PAYMENT_ORDERS.map");
    expect(page).toContain("paymentViewCountWords(");
    expect(page).toContain("clientPaymentsWords(");
    expect(page).toContain("PAYMENT_VIEW_EMPTY[view]");

    const biggest = readFileSync("lib/db/payments-sorted.ts", "utf8");
    expect(biggest).toContain('order("amount_cents", { ascending: false })');
    expect(biggest).toContain('.eq("tenant_id", tenantId)');

    const byClient = readFileSync("lib/db/payments-by-client.ts", "utf8");
    expect(byClient).toContain('.gte("paid_on", options.since)');
    expect(byClient).toContain('.eq("tenant_id", tenantId)');
  });
});
