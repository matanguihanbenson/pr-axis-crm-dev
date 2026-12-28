import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

mock.module("server-only", () => ({}));

let currentState;

mock.module("@/lib/db/customer-invoice-links", () => ({
  getCustomerInvoiceForSend: async (_admin, tenantId, invoiceId) => {
    const invoice = currentState.invoice;
    if (!invoice || invoice.tenantId !== tenantId || invoice.id !== invoiceId) {
      return { ok: true, data: null };
    }
    return { ok: true, data: invoice };
  },
}));

mock.module("@/lib/db/limits", () => ({
  planLimitRefusal: async () => currentState.allowance,
}));

mock.module("@/lib/db/email-templates", () => ({
  listEmailTemplates: async () => ({ ok: true, data: currentState.templates ?? [] }),
}));

mock.module("@/lib/db/messages", () => ({
  createOutboundMessage: async (_admin, tenantId, input) => {
    currentState.messages.push({ tenantId, ...input });
    return { ok: true, data: { id: "msg-1" } };
  },
  markMessageResult: async () => ({ ok: true }),
}));

mock.module("@/lib/mail/send", () => ({
  sendMail: async (_admin, input) => {
    currentState.sends.push(input);
    return currentState.sendOutcome ?? { ok: true, providerMessageId: "provider-1" };
  },
}));

const { INVOICE_RECEIPT, canSendReceipt, receiptConfirmText, receiptPaidWords } = await import(
  "@/lib/invoice-receipt"
);
const { invoiceReceiptMailBody, invoiceReceiptMailSubject } = await import(
  "@/lib/mail/invoice-send"
);
const { sendCustomerInvoiceReceipt } = await import("@/lib/invoice-receipt-send");
const { buildInvoiceHistory } = await import("@/lib/invoice-history");
const { dateWords } = await import("@/lib/quotes-words");

function state(overrides = {}) {
  return {
    invoice: {
      tenantId: "tenant-a",
      id: "inv-1",
      number: "INV-1042",
      state: "paid",
      token: "b".repeat(48),
      contactId: "contact-1",
      contactName: "Paying Client",
      contactEmail: "buyer@example.com",
      companyName: null,
      issueDate: "2026-12-01",
      dueDate: "2026-12-18",
      currency: "USD",
      note: null,
      totalCents: 100000,
      paidCents: 60000,
      owedCents: 0,
      paidAt: "2026-12-20T09:00:00.000Z",
      brand: {
        businessName: "Ana Co",
        logoUrl: null,
        theme: "classic",
        mode: "light",
        businessPhone: "+63 900 000 0000",
        contactPhone: null,
        contactEmail: "hello@anaco.example",
        bookingLink: null,
      },
      lines: [],
    },
    allowance: null,
    templates: [],
    messages: [],
    sends: [],
    sendOutcome: undefined,
    ...overrides,
  };
}

async function send(overrides = {}) {
  currentState = state(overrides);
  const result = await sendCustomerInvoiceReceipt(
    {},
    { tenantId: "tenant-a", invoiceId: "inv-1", timeZone: "Asia/Manila", from: "crm@example.com" },
  );
  return { result, state: currentState };
}

test("a paid invoice sends one short receipt with the number, the paid total and the paid day", async () => {
  const { result, state: after } = await send();
  assert.equal(result.ok, true);
  assert.equal(result.toEmail, "buyer@example.com");
  assert.equal(after.sends.length, 1);

  const draft = after.sends[0].draft;
  assert.deepEqual(draft.to, ["buyer@example.com"]);
  assert.equal(draft.subject, invoiceReceiptMailSubject("Ana Co", "INV-1042"));
  assert.equal(draft.subject, "Ana Co: receipt for invoice INV-1042");
  const paidWords = receiptPaidWords(60000, 100000, "USD");
  assert.equal(draft.text.includes("INV-1042"), true);
  assert.equal(draft.text.includes(paidWords), true);
  assert.equal(draft.text.includes(dateWords("2026-12-20")), true);
  assert.equal(draft.text.includes("Ana Co"), true);
  assert.equal(after.sends[0].reason, "invoice_receipt");
  assert.equal(after.sends[0].messageKey.startsWith("invoice-receipt:inv-1:"), true);
});

test("the plain receipt names the business and the person, and reads plainly", () => {
  const body = invoiceReceiptMailBody({
    businessName: "Ana Co",
    personName: "Maria Lopez",
    number: "INV-1042",
    paidWords: "$600.00",
    paidOnWords: "20 December 2026",
  });
  assert.match(body, /^Hi Maria,/);
  assert.equal(body.includes("Invoice INV-1042"), true);
  assert.equal(body.includes("Total paid: $600.00"), true);
  assert.equal(body.includes("Paid on: 20 December 2026"), true);
  assert.equal(body.includes("This is your receipt from Ana Co."), true);
  assert.equal(body.includes("—"), false);
});

test("only a paid invoice can send a receipt, and it goes only for a writer", () => {
  assert.equal(canSendReceipt("paid", true), true);
  assert.equal(canSendReceipt("sent", true), false);
  assert.equal(canSendReceipt("draft", true), false);
  assert.equal(canSendReceipt("void", true), false);
  assert.equal(canSendReceipt("paid", false), false);
  assert.equal(
    receiptConfirmText("INV-1042", "buyer@example.com"),
    "Send a receipt for invoice INV-1042 to buyer@example.com?",
  );
});

test("an unpaid invoice, a cancelled invoice and a client with no email are refused with one plain line", async () => {
  const sent = await send({ invoice: { ...state().invoice, state: "sent", paidCents: 100000 } });
  assert.equal(sent.result.ok, false);
  assert.equal(sent.result.error, INVOICE_RECEIPT.notPaid);
  assert.equal(sent.state.sends.length, 0);

  const cancelled = await send({ invoice: { ...state().invoice, state: "void" } });
  assert.equal(cancelled.result.error, INVOICE_RECEIPT.voided);
  assert.equal(cancelled.state.sends.length, 0);

  const noEmail = await send({ invoice: { ...state().invoice, contactEmail: null } });
  assert.equal(noEmail.result.error, INVOICE_RECEIPT.noEmail);
  assert.equal(noEmail.state.sends.length, 0);

  const otherBusiness = await send({
    invoice: { ...state().invoice, tenantId: "tenant-b" },
  });
  assert.equal(otherBusiness.result.error, INVOICE_RECEIPT.notFound);
  assert.equal(otherBusiness.state.sends.length, 0);
});

test("the shared email allowance and the mail provider refusals say nothing was sent", async () => {
  const usedUp = await send({ allowance: "The email allowance for this month is used up." });
  assert.equal(usedUp.result.error, "The email allowance for this month is used up.");
  assert.equal(usedUp.state.sends.length, 0);

  const paused = await send({
    sendOutcome: { ok: false, message: "paused", reason: "paused" },
  });
  assert.equal(paused.result.error, INVOICE_RECEIPT.paused);

  const refused = await send({
    sendOutcome: { ok: false, message: "bad address", reason: "provider" },
  });
  assert.equal(refused.result.error, INVOICE_RECEIPT.refused);

  const unknown = await send({
    sendOutcome: { ok: false, message: "boom", reason: "message" },
  });
  assert.equal(unknown.result.error, INVOICE_RECEIPT.failed);
});

test("the receipt uses the hand-marked paid day, else the newest payment day", async () => {
  const handMarked = await send({
    invoice: { ...state().invoice, paidAt: "2026-12-10T09:00:00.000Z" },
  });
  assert.equal(handMarked.state.sends[0].draft.text.includes(dateWords("2026-12-10")), true);
});

test("the invoice history shows one Receipt sent row with who sent it", () => {
  const entries = buildInvoiceHistory({
    state: "paid",
    sentAt: "2026-12-02T09:00:00.000Z",
    paidAt: "2026-12-20T09:00:00.000Z",
    voidedAt: null,
    currency: "USD",
    payments: [],
    reminders: [],
    receipts: [{ id: "act-1", at: "2026-12-21T09:00:00.000Z", actorName: "Ana Cruz" }],
    createdAt: "2026-12-01T09:00:00.000Z",
    totalCents: 100000,
    creatorName: "Ana Cruz",
    senderName: "Ana Cruz",
    paidByName: "Ana Cruz",
  });
  const receipt = entries.find((entry) => entry.key === "receipt-act-1");
  assert.ok(receipt);
  assert.equal(receipt.title, "Receipt sent");
  assert.equal(receipt.detail, "By Ana Cruz");
});

test("the action, the button, the card and the template carry the one-receipt rules", () => {
  const actions = readFileSync("app/(client)/invoices/actions.ts", "utf8");
  assert.equal(actions.includes("sendInvoiceReceiptAction"), true);
  assert.equal(actions.includes('action: "invoice.receipt_sent"'), true);
  assert.equal(actions.includes("sendCustomerInvoiceReceipt"), true);

  const button = readFileSync("components/client/invoices/SendReceiptButton.tsx", "utf8");
  assert.equal(button.includes("sendInvoiceReceiptAction"), true);
  assert.equal(button.includes("INVOICE_RECEIPT.noEmail"), true);
  assert.equal(button.includes("INVOICE_RECEIPT.sendingToast"), true);
  assert.equal(button.includes("router.refresh()"), true);

  const card = readFileSync("components/client/invoices/InvoiceActionsCard.tsx", "utf8");
  assert.equal(card.includes("SendReceiptButton"), true);
  assert.equal(card.includes('state === "paid"'), true);

  const sendModule = readFileSync("lib/invoice-receipt-send.ts", "utf8");
  assert.equal(sendModule.includes("planLimitRefusal"), true);
  assert.equal(sendModule.includes("getCustomerInvoiceForSend"), true);

  const mail = readFileSync("lib/mail/invoice-send.ts", "utf8");
  assert.equal(mail.includes("sendInvoiceReceiptMail"), true);
  assert.equal(mail.includes("listEmailTemplates"), true);
  assert.match(mail, /kind === "receipt"/);

  const activity = readFileSync("lib/activity.ts", "utf8");
  assert.equal(activity.includes('"invoice.receipt_sent"'), true);
  assert.equal(activity.includes("sent a receipt for invoice"), true);

  const designs = readFileSync("lib/email-starter-designs.ts", "utf8");
  assert.equal(designs.includes('id: "invoice-receipt"'), true);
  assert.equal(designs.includes("Receipt for invoice {{invoice.number}}"), true);
});
