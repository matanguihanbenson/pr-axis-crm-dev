import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import { QUOTE_FOLLOW_UP, quoteFollowUpPreview } from "@/lib/quotes-words";

describe("the quote follow-up", () => {
  test("previews a plain message that names the amount and the wait", () => {
    const body = quoteFollowUpPreview({
      personName: "Ana Cruz",
      number: "Q-104",
      title: "Roof repair",
      totalWords: "$1,200",
      waitWords: "Waiting 9 days",
    });
    expect(body.startsWith("Hi Ana,")).toBe(true);
    expect(body).toContain("quote Q-104 for Roof repair");
    expect(body).toContain("Total: $1,200");
    expect(body).toContain("Waiting 9 days");
    expect(body).toContain("Thank you,");
    expect(quoteFollowUpPreview({
      personName: null,
      number: "Q-1",
      title: "Fence",
      totalWords: "$40",
      waitWords: "Sent today",
    }).startsWith("Hi there,")).toBe(true);
  });

  test("keeps the three states and the action words", () => {
    expect(QUOTE_FOLLOW_UP.press).toBe("Send a follow-up");
    expect(QUOTE_FOLLOW_UP.reminderPress).toBe("Send a reminder");
    expect(QUOTE_FOLLOW_UP.reminderConfirm("Q-104", "ana@example.com")).toBe(
      "Send a reminder for quote Q-104 to ana@example.com?",
    );
    expect(QUOTE_FOLLOW_UP.reminderNoEmail).toContain("no email address");
    expect(QUOTE_FOLLOW_UP.sending).toContain("…");
    expect(QUOTE_FOLLOW_UP.sent.length).toBeGreaterThan(0);
    expect(QUOTE_FOLLOW_UP.failed).toContain("Nothing was sent");
  });

  test("reuses the chase action, gated by write and mail, on both lists", () => {
    const button = readFileSync("components/client/quotes/QuoteFollowUpButton.tsx", "utf8");
    expect(button).toContain("if (isRow && !canRemind) return null;");
    expect(button).toContain("QUOTE_FOLLOW_UP.reminderConfirm(number ?? \"\", email)");
    expect(button).toContain("confirmDisabled={pending || (isRow && !email)}");
    expect(button).toContain("chaseQuoteAction(quoteId)");
    expect(button).toContain("ConfirmDialog");
    expect(button).toContain('type: "loading"');
    expect(button).toContain("toast.error(QUOTE_FOLLOW_UP.notSent");
    expect(button).toContain("router.refresh()");

    const page = readFileSync("app/(client)/quotes/page.tsx", "utf8");
    expect(page).toContain("QuoteFollowUpButton");
    expect(page).toContain('canWrite && quote.status === "sent" && mailReady');
    expect(page).toContain("platformFromAddress()");
    expect(page).not.toContain("ChaseItButton");

    const followUps = readFileSync("app/(client)/follow-ups/page.tsx", "utf8");
    expect(followUps).toContain("QuoteFollowUpButton");
    expect(followUps).toContain('variant="row"');
    expect(followUps).toContain("canRemind={canRemind}");
    expect(followUps).toContain("contactEmail={quote.contactEmail}");

    const chase = readFileSync("app/(client)/quotes/chase.ts", "utf8");
    expect(chase).toContain("waitedWords: chaseWaitedWords(quote.sentAt, input.today)");
    expect(chase).toContain("sendQuoteChaseMail");

    const mail = readFileSync("lib/mail/quote-send.ts", "utf8");
    expect(mail).toContain("waitedWords?: string");
    expect(mail).toContain("copy.waitedWords,");
    expect(mail).not.toContain("customer_invoice_reminders");
  });
});
