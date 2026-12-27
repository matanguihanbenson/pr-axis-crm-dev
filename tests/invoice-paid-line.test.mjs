import { describe, expect, test } from "bun:test";
import { invoicePaidLineWords } from "@/lib/invoice-words";

const base = {
  totalCents: 100000,
  paidCents: 40000,
  owedCents: 60000,
  currency: "USD",
  businessCurrency: "USD",
  isPaid: false,
};

describe("the paid line on an invoice", () => {
  test("says what came in, out of what, and what is left", () => {
    expect(invoicePaidLineWords(base)).toBe("$400.00 of $1,000.00 paid, $600.00 left");
  });

  test("gives no line when nothing is paid", () => {
    expect(invoicePaidLineWords({ ...base, paidCents: 0, owedCents: 100000 })).toBeNull();
  });

  test("says Paid in full only when recorded payments cover the total", () => {
    expect(invoicePaidLineWords({ ...base, paidCents: 100000, owedCents: 0 })).toBe("Paid in full");
    expect(invoicePaidLineWords({ ...base, paidCents: 0, owedCents: 0, isPaid: true })).toBe(
      "Marked paid, no payment recorded",
    );
    expect(invoicePaidLineWords({ ...base, paidCents: 100000, owedCents: 0, isPaid: true })).toBe(
      "Paid in full",
    );
  });

  test("stays quiet for another currency, with no conversion", () => {
    expect(invoicePaidLineWords({ ...base, currency: "EUR", businessCurrency: "USD" })).toBeNull();
  });
});
