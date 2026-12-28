import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import {
  DEPOSIT_DEFAULT_PERCENT,
  INVOICE_DEPOSIT,
  depositAmountText,
  depositCents,
  depositLineWords,
  isDepositInvoiceLine,
  parseDepositAmount,
} from "@/lib/invoice-deposit";

describe("the deposit invoice", () => {
  test("counts the share of the quote and names the line", () => {
    expect(DEPOSIT_DEFAULT_PERCENT).toBe(50);
    expect(depositCents(240000, 50)).toBe(120000);
    expect(depositCents(240000, 30)).toBe(72000);
    expect(depositCents(240000, 100)).toBe(240000);
    expect(depositCents(99999, 30)).toBe(30000);
    expect(depositLineWords("Q-104", 50)).toBe("50% deposit for quote Q-104");
    expect(depositLineWords("Q-104", 100)).toBe("100% deposit for quote Q-104");
    expect(depositLineWords("Q-104", null)).toBe("Deposit for quote Q-104");
    expect(isDepositInvoiceLine("50% deposit for quote Q-104")).toBe(true);
    expect(isDepositInvoiceLine("Deposit for quote Q-104")).toBe(true);
    expect(isDepositInvoiceLine("Roof repair")).toBe(false);
    expect(depositAmountText(120000)).toBe("1200.00");
  });

  test("reads a typed amount, and refuses zero, too much and a bad number", () => {
    expect(parseDepositAmount("1200", 240000, "USD")).toEqual({ ok: true, cents: 120000 });
    expect(parseDepositAmount("1,200.50", 240000, "USD")).toEqual({ ok: true, cents: 120050 });
    expect(parseDepositAmount("0", 240000, "USD")).toEqual({
      ok: false,
      error: INVOICE_DEPOSIT.zero,
    });
    expect(parseDepositAmount("abc", 240000, "USD")).toEqual({
      ok: false,
      error: INVOICE_DEPOSIT.badNumber,
    });
    const above = parseDepositAmount("2400.01", 240000, "USD");
    expect(above.ok).toBe(false);
    expect(above.error).toContain("$2,400");
  });

  test("the quote page offers it on an accepted quote with a value only", () => {
    const page = readFileSync("app/(client)/quotes/[id]/page.tsx", "utf8");
    expect(page).toContain("<MakeDepositButton");
    expect(page).toContain('data.status === "accepted" && data.totalCents > 0');
    expect(page).toContain("INVOICE_DEPOSIT.open");
    expect(page).toContain("existingInvoice.deposit");
  });

  test("one press makes the draft from the quote and sets the share", () => {
    const action = readFileSync("app/(client)/quotes/actions.ts", "utf8");
    expect(action).toContain("makeDepositInvoiceFromQuoteAction");
    expect(action).toContain("createInvoiceFromQuote(supabase, tenantId, quoteId, today)");
    expect(action).toContain("updateInvoiceDraft(supabase, made.data.id");
    expect(action).toContain("depositLineWords(quote.data.number, percent)");
    expect(action).toContain("unitPriceCents: shareCents");
    expect(action).toContain("INVOICE_DEPOSIT.alreadyDeposit");

    const reader = readFileSync("lib/db/customer-invoices.ts", "utf8");
    expect(reader).toContain("deposit: (result.data.lines ?? [])");
    expect(reader).toContain("isDepositInvoiceLine");

    const button = readFileSync("components/client/invoices/MakeDepositButton.tsx", "utf8");
    expect(button).toContain("ConfirmDialog");
    expect(button).toContain('type: "loading"');
    expect(button).toContain('type="radio"');
    expect(button).toContain("INVOICE_DEPOSIT.amountLabel(currency)");
    expect(button).toContain("min-h-11");
  });
});
