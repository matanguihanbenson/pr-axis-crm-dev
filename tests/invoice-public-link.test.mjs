import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

mock.module("server-only", () => ({}));
mock.module("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

const { InvoiceSheetView } = await import("@/components/invoice/InvoiceSheetView");
const { invoiceSheet } = await import("@/lib/invoice-sheet");
const { INVOICE_PUBLIC } = await import("@/lib/invoice-words");
const { getCustomerInvoiceByToken, getCustomerInvoiceLinkToken } = await import(
  "@/lib/db/customer-invoice-links"
);
const { newInvoiceToken, invoiceLink } = await import("@/lib/mail/invoice-send");
const { copyLinkText, QUOTE_CLIENT_LINK } = await import("@/lib/quote-client-link");

const TODAY = "2026-12-20";

const ROWS = [
  {
    id: "invoice-a",
    tenant_id: "tenant-a",
    token: "a".repeat(48),
    number: "INV-100",
    state: "sent",
    issue_date: "2026-12-15",
    due_date: "2026-12-31",
    currency: "USD",
    note: "Pay by bank.",
    total_cents: 20000,
    paid_at: null,
    contact: { name: "Client A" },
    tenant: {
      business_name: "Business A",
      logo_url: "https://cdn.example.test/a-logo.png",
      timezone: "Asia/Manila",
      payment_instructions: "Bank: 1234",
    },
    lines: [
      {
        id: "line-a1",
        description: "Door repair",
        quantity: 1,
        unit_price_cents: 12000,
        amount_cents: 12000,
        position: 0,
      },
      {
        id: "line-a2",
        description: "Paint",
        quantity: 2,
        unit_price_cents: 4000,
        amount_cents: 8000,
        position: 1,
      },
    ],
    payments: [
      {
        amount_cents: 5000,
        paid_on: "2026-12-16",
        created_at: "2026-12-16T01:00:00.000Z",
      },
    ],
  },
  {
    id: "invoice-b",
    tenant_id: "tenant-b",
    token: "b".repeat(48),
    number: "INV-200",
    state: "sent",
    issue_date: "2026-12-15",
    due_date: "2026-12-31",
    currency: "USD",
    note: null,
    total_cents: 50000,
    paid_at: null,
    contact: { name: "Client B" },
    tenant: {
      business_name: "Business B",
      logo_url: "https://cdn.example.test/b-logo.png",
      timezone: "Asia/Manila",
      payment_instructions: null,
    },
    lines: [
      {
        id: "line-b1",
        description: "Secret work",
        quantity: 1,
        unit_price_cents: 50000,
        amount_cents: 50000,
        position: 0,
      },
    ],
    payments: [],
  },
  {
    id: "invoice-void",
    tenant_id: "tenant-a",
    token: "c".repeat(48),
    number: "INV-300",
    state: "void",
    issue_date: "2026-12-15",
    due_date: "2026-12-31",
    currency: "USD",
    note: null,
    total_cents: 10000,
    paid_at: null,
    contact: { name: "Client A" },
    tenant: {
      business_name: "Business A",
      logo_url: null,
      timezone: "Asia/Manila",
      payment_instructions: null,
    },
    lines: [],
    payments: [],
  },
];

function fakeAdmin(rows) {
  const calls = [];
  const admin = {
    from(table) {
      assert.equal(table, "customer_invoices");
      const call = { table, select: "", filters: [], states: null };
      calls.push(call);
      const builder = {
        select(columns) {
          call.select = columns;
          return builder;
        },
        eq(column, value) {
          call.filters.push([column, value]);
          return builder;
        },
        is(column, value) {
          call.is = [column, value];
          return builder;
        },
        in(column, values) {
          assert.equal(column, "state");
          call.states = values;
          return builder;
        },
        async maybeSingle() {
          if (call.select === "token") {
            const tenantId = call.filters.find(([column]) => column === "tenant_id")?.[1];
            const id = call.filters.find(([column]) => column === "id")?.[1];
            const row = rows.find((item) => item.tenant_id === tenantId && item.id === id);
            return { data: row ? { token: row.token } : null, error: null };
          }
          if (call.states) {
            const token = call.filters.find(([column]) => column === "token")?.[1];
            const row = rows.find(
              (item) =>
                item.token === token &&
                call.states.includes(item.state) &&
                (!call.is || !item.deleted_at),
            );
            return { data: row ?? null, error: null };
          }
          return { data: null, error: null };
        },
      };
      return builder;
    },
  };
  return { admin, calls };
}

function tokenView(row) {
  const lines = row.lines;
  const totalCents = row.total_cents;
  const paidCents = row.payments.reduce((sum, payment) => sum + payment.amount_cents, 0);
  const owedCents = row.state === "paid" ? 0 : Math.max(totalCents - paidCents, 0);
  let running = 0;
  const payments = row.payments.flatMap((payment) => {
    running += payment.amount_cents;
    return [
      {
        paidOn: payment.paid_on,
        amountCents: payment.amount_cents,
        balanceAfterCents: Math.max(totalCents - running, 0),
      },
    ];
  });
  return {
    state: row.state === "paid" ? "paid" : "open",
    number: row.number,
    businessName: row.tenant.business_name,
    logoUrl: row.tenant.logo_url,
    paymentInstructions: row.tenant.payment_instructions,
    personName: row.contact.name,
    issueDate: row.issue_date,
    dueDate: row.due_date,
    currency: row.currency,
    note: row.note,
    timeZone: row.tenant.timezone,
    totalCents,
    paidCents,
    owedCents,
    payments,
    lines: lines.map((line) => ({
      id: line.id,
      description: line.description,
      quantity: line.quantity,
      unitPriceCents: line.unit_price_cents,
      position: line.position,
      lineTotalCents: line.amount_cents,
    })),
  };
}

test("the public invoice token read is by random token only and loads no other business rows", async () => {
  const { admin, calls } = fakeAdmin(ROWS);
  const opened = await getCustomerInvoiceByToken(admin, "a".repeat(48));
  assert.equal(opened.ok, true, JSON.stringify(opened));
  if (!opened.ok) return;
  assert.equal(opened.data.state, "open");
  assert.equal(opened.data.businessName, "Business A");
  assert.equal(opened.data.number, "INV-100");
  assert.equal(opened.data.personName, "Client A");
  assert.equal(opened.data.lines.length, 2);
  assert.equal(JSON.stringify(opened.data).includes("Business B"), false);
  assert.equal(JSON.stringify(opened.data).includes("Client B"), false);
  assert.equal(JSON.stringify(opened.data).includes("Secret work"), false);
  assert.equal(
    JSON.stringify(opened.data).includes("INV-200"),
    false,
    "another business's invoice number does not load",
  );

  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].filters, [["token", "a".repeat(48)]]);
  assert.deepEqual(calls[0].states, ["sent", "paid"]);
  assert.equal(
    calls[0].filters.some(([column]) => column === "tenant_id"),
    false,
    "the public page trusts the token, not a tenant filter from the caller",
  );

  const voided = await getCustomerInvoiceByToken(admin, "c".repeat(48));
  assert.equal(voided.ok, true);
  if (voided.ok) assert.equal(voided.data.state, "unknown", "void tokens have no page");
  assert.equal(invoiceSheet(voided.data), null);

  const wrong = await getCustomerInvoiceByToken(admin, "d".repeat(48));
  assert.equal(wrong.ok, true);
  if (wrong.ok) assert.equal(wrong.data.state, "unknown");
  assert.equal(invoiceSheet(wrong.data), null);

  const beforeMalformed = calls.length;
  const malformed = await getCustomerInvoiceByToken(admin, "not-a-token");
  assert.equal(malformed.ok, true);
  if (malformed.ok) assert.equal(malformed.data.state, "unknown");
  assert.equal(calls.length, beforeMalformed, "a malformed token never queries the database");
});

test("the invoice detail link read is tenant scoped and never returns another business's token", async () => {
  const { admin, calls } = fakeAdmin(ROWS);
  const own = await getCustomerInvoiceLinkToken(admin, "tenant-a", "invoice-a");
  assert.equal(own.ok, true, JSON.stringify(own));
  if (own.ok) assert.equal(own.data, "a".repeat(48));
  assert.deepEqual(calls[0].filters, [
    ["tenant_id", "tenant-a"],
    ["id", "invoice-a"],
  ]);

  const otherBusiness = await getCustomerInvoiceLinkToken(admin, "tenant-b", "invoice-a");
  assert.equal(otherBusiness.ok, true);
  if (otherBusiness.ok) assert.equal(otherBusiness.data, null);
});

test("the public invoice page has the required fields and three plain status lines", () => {
  const openView = tokenView(ROWS[0]);
  const openSheet = invoiceSheet(openView, TODAY);
  assert.ok(openSheet);
  assert.equal(openSheet.statusLine, "This invoice is waiting for payment.");
  assert.equal(openSheet.paidWords, "$50.00");
  assert.equal(openSheet.owedWords, "$150.00");
  const openHtml = renderToStaticMarkup(createElement(InvoiceSheetView, { sheet: openSheet }));
  for (const expected of [
    "Business A",
    "a-logo.png",
    "INV-100",
    "Client A",
    "Door repair",
    "Paint",
    "$120.00",
    "$40.00",
    "$80.00",
    "$200.00",
    "$50.00",
    "$150.00",
    "Dec 31, 2026",
    "Total billed",
    "Paid",
    "Still owed",
    "This invoice is waiting for payment.",
  ]) {
    assert.ok(openHtml.includes(expected), `the public invoice shows ${expected}`);
  }
  assert.doesNotMatch(openHtml, /<form/i, "the public invoice has no payment form");
  assert.doesNotMatch(openHtml, /Business B|Client B|INV-200|Secret work/);
  assert.equal(openHtml.includes("This invoice is paid."), false);
  assert.equal(openHtml.includes("This invoice is overdue."), false);

  const overdueSheet = invoiceSheet({ ...openView, dueDate: "2026-12-01" }, TODAY);
  assert.ok(overdueSheet);
  assert.equal(overdueSheet.statusLine, "This invoice is overdue.");
  const overdueHtml = renderToStaticMarkup(
    createElement(InvoiceSheetView, { sheet: overdueSheet }),
  );
  assert.ok(overdueHtml.includes("This invoice is overdue."));

  const paidView = {
    ...openView,
    state: "paid",
    paidCents: 20000,
    owedCents: 0,
    payments: [
      {
        paidOn: "2026-12-16",
        amountCents: 20000,
        balanceAfterCents: 0,
      },
    ],
  };
  const paidSheet = invoiceSheet(paidView, TODAY);
  assert.ok(paidSheet);
  assert.equal(paidSheet.statusLine, "This invoice is paid.");
  assert.equal(paidSheet.paidWords, "$200.00");
  assert.equal(paidSheet.owedWords, "$0.00");
  const paidHtml = renderToStaticMarkup(createElement(InvoiceSheetView, { sheet: paidSheet }));
  assert.ok(paidHtml.includes("This invoice is paid."));
  assert.equal(paidHtml.includes("This invoice is waiting for payment."), false);
  assert.equal(paidHtml.includes("This invoice is overdue."), false);
});

test("any bad token returns the one plain unavailable page with no session", () => {
  assert.equal(INVOICE_PUBLIC.unavailable, "This invoice is no longer available.");
  const page = readFileSync("app/i/[token]/page.tsx", "utf8");
  assert.equal(page.includes("getClientSession") || page.includes("requireClient"), false);
  assert.ok(page.includes("getAdminSupabase"));
  assert.ok(page.includes("getCustomerInvoiceByToken"));
  assert.ok(page.includes("InvoiceSheetView"));
  assert.equal(
    (page.match(/INVOICE_PUBLIC\.unavailable/g) ?? []).length,
    3,
    "missing admin, read error and unknown/void/draft tokens all show the same line",
  );
  assert.equal(page.includes("INVOICE_PUBLIC.cancelled"), false);
  assert.equal(page.includes("This invoice is no longer available."), false, "the page reads the constant");
});

test("the invoice token is random, stored in the existing field and never the invoice id", () => {
  const first = newInvoiceToken();
  const second = newInvoiceToken();
  const uuid = "123e4567-e89b-12d3-a456-426614174000";
  assert.match(first, /^[0-9a-f]{48}$/);
  assert.match(second, /^[0-9a-f]{48}$/);
  assert.notEqual(first, second);
  assert.notEqual(first, uuid);
  assert.equal(invoiceLink(first, "https://app.example.test/"), `https://app.example.test/i/${first}`);
  assert.equal(
    invoiceLink(first, "https://app.example.test").endsWith(`/i/${first}`),
    true,
  );

  const send = readFileSync("app/(client)/invoices/send.ts", "utf8");
  assert.ok(send.includes("newInvoiceToken()"), "the send uses the random token helper");
  assert.equal(send.includes("randomBytes"), false);

  const migration = readFileSync(
    "supabase/migrations/20261215004000_customer_invoices_send.sql",
    "utf8",
  );
  assert.ok(migration.includes("add column if not exists token text"));
  assert.match(migration, /char_length\(token\) between 32 and 64/i);
  assert.match(migration, /create unique index if not exists customer_invoices_token_idx/i);

  const page = readFileSync("app/i/[token]/page.tsx", "utf8");
  assert.ok(page.includes("getCustomerInvoiceByToken(admin, token)"));
  assert.equal(page.includes("tenant_id"), false, "the public page reads by token only");
});

test("the copy client link action has a copied outcome and a plain refusal line", async () => {
  assert.equal(QUOTE_CLIENT_LINK.press, "Copy client link");
  assert.equal(QUOTE_CLIENT_LINK.copied, "Link copied");
  assert.equal(QUOTE_CLIENT_LINK.failed, "The link could not be copied.");

  const copied = [];
  const ok = await copyLinkText("https://app.example.test/i/abc", {
    async writeText(text) {
      copied.push(text);
    },
  });
  assert.equal(ok, true);
  assert.deepEqual(copied, ["https://app.example.test/i/abc"]);

  const refused = await copyLinkText("https://app.example.test/i/abc", {
    async writeText() {
      throw new Error("NotAllowedError");
    },
  });
  assert.equal(refused, false);
  assert.equal(await copyLinkText("x", undefined), false);

  const page = readFileSync("app/(client)/invoices/[id]/page.tsx", "utf8");
  const actions = readFileSync("components/client/invoices/InvoiceActionsCard.tsx", "utf8");
  const button = readFileSync("components/client/quotes/CopyClientLinkButton.tsx", "utf8");
  assert.ok(page.includes("getCustomerInvoiceLinkToken(supabase, tenant.id, data.id)"));
  assert.ok(page.includes("invoiceLink(linkToken.data)"));
  assert.ok(page.includes("<CopyClientLinkButton value={clientLink} />"));
  assert.ok(actions.includes("CopyClientLinkButton"));
  assert.ok(actions.includes("copyAction ??"));
  assert.ok(actions.includes("<InvoiceStateButtons"));
  assert.ok(actions.includes("<InvoiceRecordPaymentButton"));
  assert.ok(actions.includes("<InvoiceReminderSendButton"));
  assert.ok(button.includes("QUOTE_CLIENT_LINK.copied"));
  assert.ok(button.includes("QUOTE_CLIENT_LINK.failed"));
  assert.ok(button.includes("min-h-11"));
});

test("the invoice help article covers the client link and answers with no dead links", () => {
  const guides = readFileSync("lib/guides-content.ts", "utf8");
  const start = guides.indexOf('slug: "invoice-page"');
  const end = guides.indexOf('slug: "payments-page"', start);
  assert.ok(start > 0 && end > start);
  const article = guides.slice(start, end);
  for (const expected of [
    "Copy client link",
    "Link copied",
    "The link could not be copied.",
    "This invoice is waiting for payment.",
    "This invoice is paid.",
    "This invoice is overdue.",
    "This invoice is no longer available.",
    '"/i/[token]"',
    "app/i/[token]/page.tsx",
    "components/client/quotes/CopyClientLinkButton.tsx",
  ]) {
    assert.ok(article.includes(expected), `the invoice help article mentions ${expected}`);
  }
});

test("a deleted invoice link reads as no longer available, with no amounts or names", async () => {
  const deletedRow = {
    ...ROWS[0],
    token: "d".repeat(48),
    deleted_at: "2026-12-20T02:00:00.000Z",
    deleted_by: null,
  };
  const liveRow = { ...ROWS[0], deleted_at: null };
  const { admin } = fakeAdmin([liveRow, deletedRow]);

  const live = await getCustomerInvoiceByToken(admin, "a".repeat(48));
  assert.equal(live.ok, true);
  if (!live.ok) return;
  assert.equal(live.data.state, "open");
  assert.equal(live.data.number, "INV-100");

  const gone = await getCustomerInvoiceByToken(admin, "d".repeat(48));
  assert.equal(gone.ok, true);
  if (!gone.ok) return;
  assert.equal(gone.data.state, "unknown");

  const page = readFileSync("app/i/[token]/page.tsx", "utf8");
  assert.ok(page.includes("INVOICE_PUBLIC.unavailable"));
  assert.equal(INVOICE_PUBLIC.unavailable, "This invoice is no longer available.");
  const sheet = invoiceSheet(live.data, TODAY);
  assert.ok(sheet, "a live invoice still builds its sheet");
  const html = renderToStaticMarkup(createElement(InvoiceSheetView, { sheet }));
  assert.ok(html.includes("INV-100"));
});
