import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import { REMINDER_MESSAGE, reminderMessage } from "@/lib/reminder-message";
import { copyText } from "@/lib/clipboard";

describe("the copy a reminder message", () => {
  test("names the client, the record, the amount, the wait and the business", () => {
    const invoice = reminderMessage({
      kind: "invoice",
      clientName: "Ana Cruz",
      number: "INV-0007",
      amountWords: "$2,400",
      days: 9,
      businessName: "Acme Studio",
    });
    expect(invoice.startsWith("Hi Ana,")).toBe(true);
    expect(invoice).toContain("This is Acme Studio about invoice INV-0007 for $2,400. It is 9 days late.");
    expect(invoice).toContain("Please reply when you can.");
    expect(invoice).not.toContain("http");

    const quote = reminderMessage({
      kind: "quote",
      clientName: "Ana Cruz",
      number: "Q-104",
      amountWords: "$2,400",
      days: 9,
      businessName: "Acme Studio",
    });
    expect(quote).toContain("quote Q-104 for $2,400. It has been waiting 9 days.");
    expect(quote).not.toContain("<");
  });

  test("keeps one day, no days and a missing name plain", () => {
    const one = reminderMessage({
      kind: "invoice",
      clientName: "Ana Cruz",
      number: "INV-1",
      amountWords: "$40",
      days: 1,
      businessName: "Acme",
    });
    expect(one).toContain("It is 1 day late.");
    const sameDay = reminderMessage({
      kind: "quote",
      clientName: null,
      number: "Q-1",
      amountWords: "$40",
      days: 0,
      businessName: "Acme",
    });
    expect(sameDay.startsWith("Hi there,")).toBe(true);
    expect(sameDay).toContain("It was sent today.");
  });

  test("copies text through the one clipboard step", async () => {
    let written = null;
    const ok = await copyText("hello", {
      writeText: async (value) => {
        written = value;
      },
    });
    expect(ok).toBe(true);
    expect(written).toBe("hello");
    const refused = await copyText("hello", {
      writeText: async () => {
        throw new Error("denied");
      },
    });
    expect(refused).toBe(false);
    expect(await copyText("hello", undefined)).toBe(false);
  });

  test("the button copies, toasts, and says so when the browser refuses", () => {
    expect(REMINDER_MESSAGE.press).toBe("Copy a reminder message");
    expect(REMINDER_MESSAGE.copied.length).toBeGreaterThan(0);
    const button = readFileSync("components/client/reminders/CopyReminderButton.tsx", "utf8");
    expect(button).toContain("copyText(message)");
    expect(button).toContain("toast.success(REMINDER_MESSAGE.copied");
    expect(button).toContain("REMINDER_MESSAGE.failed");
    expect(button).toContain("min-h-11");

    const invoicePage = readFileSync("app/(client)/invoices/[id]/page.tsx", "utf8");
    expect(invoicePage).toContain("reminderMessage({");
    expect(invoicePage).toContain('kind: "invoice"');
    expect(invoicePage).toContain("reminderText={reminderText}");

    const quotePage = readFileSync("app/(client)/quotes/[id]/page.tsx", "utf8");
    expect(quotePage).toContain('kind: "quote"');
    expect(quotePage).toContain("<CopyReminderButton message={reminderText} />");

    const card = readFileSync("components/client/invoices/InvoiceActionsCard.tsx", "utf8");
    expect(card).toContain("<CopyReminderButton message={reminderText} />");
  });
});
