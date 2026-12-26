import { beforeEach, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

let currentSession;
let featureCalls = [];
let activityCalls = [];
let store;

mock.module("@/lib/auth/session", () => ({
  getClientSession: async () => currentSession,
  getEnabledFeatureKeys: async () => ["core_crm:quotes"],
  getEnabledModuleIds: async () => ["core_crm"],
}));

mock.module("@/lib/auth/modules", () => ({
  requireFeatureEnabled: async (tenantId, moduleId, featureId) => {
    featureCalls.push([tenantId, moduleId, featureId]);
  },
}));

mock.module("@/lib/supabase/server", () => ({
  getServerSupabase: async () => ({}),
}));

mock.module("@/lib/supabase/admin", () => ({
  getAdminSupabase: () => null,
}));

mock.module("@/lib/db/quotes", () => ({
  todayIn: () => "2026-12-21",
}));

mock.module("@/lib/db/activity", () => ({
  readInvoiceNumber: async () => null,
  recordActivity: async (input) => {
    activityCalls.push(input);
  },
  userActor: (session) => ({
    userId: session.userId,
    name: session.profile?.full_name?.trim() || session.email?.trim() || "Team member",
  }),
}));

mock.module("@/lib/db/customer-invoices", () => ({
  getInvoiceForQuote: async (supabase, tenantId, quoteId) =>
    store.getInvoice(tenantId, quoteId),
  createInvoiceFromQuote: async (supabase, tenantId, quoteId, today) =>
    store.createInvoice(tenantId, quoteId, today),
  recordCustomerInvoicePayment: async () => ({ ok: true, data: { id: "payment" } }),
  removeCustomerInvoicePayment: async () => ({ ok: true, data: "draft" }),
  setCustomerInvoiceState: async () => ({ ok: true, data: true }),
}));

mock.module("@/lib/db/customer-invoice-files", () => ({
  addCustomerInvoiceFiles: async () => ({ ok: true, data: [] }),
  removeCustomerInvoiceFile: async () => ({ ok: true, data: true }),
}));

mock.module("@/lib/db/customer-invoice-repeats", () => ({
  createCustomerInvoiceRepeat: async () => ({ ok: true, data: { id: "repeat" } }),
  setCustomerInvoiceRepeatState: async () => ({ ok: true, data: true }),
}));

mock.module("@/lib/db/customer-invoice-reminders", () => ({
  setCustomerInvoiceReminderMode: async () => ({ ok: true, data: true }),
}));

mock.module("@/lib/invoice-reminder-send", () => ({
  sendCustomerInvoiceReminder: async () => ({ ok: true, data: null }),
}));

mock.module("@/lib/mail/test-message", () => ({
  platformFromAddress: () => null,
}));

mock.module("@/lib/errors/log", () => ({
  failAction: async () => {},
}));

mock.module("@/app/(client)/invoices/send", () => ({
  sendInvoiceToCustomer: async () => ({ status: "failed", message: "Not sent" }),
}));

const { AppError } = await import("@/lib/errors");
const { INVOICE_MAKE, INVOICE_REFUSED } = await import("@/lib/invoice-words");
const { quoteTotalCents } = await import("@/lib/quotes-words");
const { makeInvoiceFromQuoteAction } = await import("@/app/(client)/invoices/actions");

const TENANT_A = {
  id: "tenant-a",
  business_name: "Luz Bakery",
  timezone: "Asia/Manila",
  currency_code: "USD",
};

const QUOTES = {
  accepted: {
    id: "10000000-0000-4000-8000-000000000001",
    tenantId: "tenant-a",
    number: "Q-001",
    status: "accepted",
    contactId: "contact-1",
    companyId: "company-1",
    note: "Parts arrive on Monday.",
    lines: [
      { description: "Brake pads", quantity: 2, unitPriceCents: 2500 },
      { description: "Labour", quantity: 1.5, unitPriceCents: 10000 },
    ],
  },
  sent: {
    id: "10000000-0000-4000-8000-000000000002",
    tenantId: "tenant-a",
    number: "Q-002",
    status: "sent",
    contactId: "contact-1",
    companyId: "company-1",
    note: "Leave at the back door.",
    lines: [{ description: "Cake boxes", quantity: 3, unitPriceCents: 1200 }],
  },
  declined: {
    id: "10000000-0000-4000-8000-000000000003",
    tenantId: "tenant-a",
    number: "Q-003",
    status: "declined",
    contactId: "contact-1",
    companyId: null,
    note: null,
    lines: [{ description: "Old work", quantity: 1, unitPriceCents: 5000 }],
  },
  fractional: {
    id: "10000000-0000-4000-8000-000000000004",
    tenantId: "tenant-a",
    number: "Q-004",
    status: "accepted",
    contactId: "contact-1",
    companyId: null,
    note: null,
    lines: [
      { description: "Half hour", quantity: 1.5, unitPriceCents: 999 },
      { description: "Delivery", quantity: 1, unitPriceCents: 401 },
    ],
  },
  foreign: {
    id: "10000000-0000-4000-8000-000000000005",
    tenantId: "tenant-b",
    number: "Q-900",
    status: "accepted",
    contactId: "contact-9",
    companyId: null,
    note: null,
    lines: [{ description: "Other business work", quantity: 1, unitPriceCents: 9000 }],
  },
};

function failure(message) {
  return {
    ok: false,
    error: new AppError("CRM_VALIDATION_FAILED", { detail: { thrown: message } }),
  };
}

function makeStore() {
  const quotes = new Map(
    Object.values(QUOTES).map((quote) => [
      quote.id,
      { ...quote, lines: quote.lines.map((line) => ({ ...line })) },
    ]),
  );
  const invoices = [];
  let invoiceCount = 0;
  let lock = Promise.resolve();
  let nextCreateFailure = null;

  function serialized(run) {
    const result = lock.then(run, run);
    lock = result.then(
      () => {},
      () => {},
    );
    return result;
  }

  return {
    quotes,
    invoices,
    failNextCreate(error) {
      nextCreateFailure = error;
    },
    async getInvoice(tenantId, quoteId) {
      await new Promise((resolve) => setTimeout(resolve, 5));
      const found =
        invoices.find((invoice) => invoice.tenantId === tenantId && invoice.quoteId === quoteId) ??
        null;
      return {
        ok: true,
        data: found ? { id: found.id, number: found.number } : null,
      };
    },
    async createInvoice(tenantId, quoteId, today) {
      if (nextCreateFailure) {
        const error = nextCreateFailure;
        nextCreateFailure = null;
        return { ok: false, error };
      }
      return serialized(async () => {
        const quote = quotes.get(quoteId);
        if (!quote || quote.tenantId !== tenantId) {
          return failure("that quote is not in this business");
        }
        if (quote.status === "declined") {
          return failure("a declined quote cannot be invoiced");
        }
        if (quote.status !== "accepted" && quote.status !== "sent") {
          return failure("only an accepted or sent quote can be invoiced");
        }
        if (
          invoices.some(
            (invoice) => invoice.tenantId === tenantId && invoice.quoteId === quoteId,
          )
        ) {
          return failure("that quote already has an invoice");
        }
        await new Promise((resolve) => setTimeout(resolve, 10));
        const lines = quote.lines.map((line, position) => ({
          description: line.description,
          quantity: line.quantity,
          unitPriceCents: line.unitPriceCents,
          amountCents: Math.round(Number(line.quantity) * line.unitPriceCents),
          position,
        }));
        const totalCents = lines.reduce((sum, line) => sum + line.amountCents, 0);
        invoiceCount += 1;
        const invoice = {
          id: `invoice-${invoiceCount}`,
          number: `INV-${String(invoiceCount).padStart(4, "0")}`,
          tenantId,
          quoteId,
          contactId: quote.contactId,
          companyId: quote.companyId,
          issueDate: today,
          dueDate: "2027-01-04",
          currency: "USD",
          note: quote.number,
          state: "draft",
          lines,
          totalCents,
          token: null,
          payments: [],
          reminders: [],
        };
        invoices.push(invoice);
        return { ok: true, data: { id: invoice.id, number: invoice.number } };
      });
    },
  };
}

beforeEach(() => {
  store = makeStore();
  featureCalls = [];
  activityCalls = [];
  currentSession = {
    ok: true,
    data: {
      tenant: TENANT_A,
      role: "client_admin",
      userId: "user-1",
      email: "ana@example.com",
      profile: { full_name: "Ana Cruz" },
    },
  };
});

test("an accepted quote makes one draft invoice with the quote number in the note, one activity row, and leaves the quote alone", async () => {
  const result = await makeInvoiceFromQuoteAction(QUOTES.accepted.id);
  assert.equal(result.error, null, JSON.stringify(result));
  assert.equal(result.number, "INV-0001");
  assert.equal(result.existing, undefined);
  assert.equal(store.invoices.length, 1);

  const invoice = store.invoices[0];
  assert.equal(invoice.state, "draft");
  assert.equal(invoice.contactId, "contact-1");
  assert.equal(invoice.companyId, "company-1");
  assert.equal(invoice.issueDate, "2026-12-21");
  assert.equal(invoice.note, "Q-001", "the quote number is copied into the invoice note");
  assert.equal(invoice.token, null, "no quote token is copied");
  assert.deepEqual(invoice.payments, [], "no payment state is copied");
  assert.deepEqual(invoice.reminders, [], "no reminders are copied");

  assert.equal(store.quotes.get(QUOTES.accepted.id).status, "accepted");
  assert.deepEqual(
    store.quotes.get(QUOTES.accepted.id).lines,
    QUOTES.accepted.lines,
    "the quote and its lines are not changed",
  );
  assert.deepEqual(featureCalls, [["tenant-a", "core_crm", "quotes"]]);
  assert.equal(activityCalls.length, 1);
  assert.equal(activityCalls[0].tenantId, "tenant-a");
  assert.equal(activityCalls[0].action, "invoice.created");
  assert.equal(activityCalls[0].targetType, "invoice");
  assert.equal(activityCalls[0].targetLabel, "INV-0001");
});

test("a declined quote is refused plainly and makes no invoice", async () => {
  const result = await makeInvoiceFromQuoteAction(QUOTES.declined.id);
  assert.equal(result.error, INVOICE_REFUSED.declined);
  assert.equal(result.id, undefined);
  assert.equal(store.invoices.length, 0);
  assert.equal(activityCalls.length, 0);
});

test("a quote with an existing invoice is refused and returns the existing one", async () => {
  const first = await makeInvoiceFromQuoteAction(QUOTES.sent.id);
  assert.equal(first.error, null);
  assert.equal(first.number, "INV-0001");

  const second = await makeInvoiceFromQuoteAction(QUOTES.sent.id);
  assert.equal(second.error, INVOICE_REFUSED.alreadyInvoiced);
  assert.equal(second.existing, true);
  assert.equal(second.id, first.id);
  assert.equal(second.number, first.number);
  assert.equal(store.invoices.length, 1, "no second invoice is made");
  assert.equal(activityCalls.length, 1, "no second activity row is written");
});

test("a foreign quote is refused plainly and makes no invoice", async () => {
  const result = await makeInvoiceFromQuoteAction(QUOTES.foreign.id);
  assert.equal(result.error, INVOICE_REFUSED.quoteNotFound);
  assert.equal(result.id, undefined);
  assert.equal(store.invoices.length, 0);
  assert.equal(activityCalls.length, 0);
});

test("copied lines keep quantity and unit price and add up to the quote total", async () => {
  const result = await makeInvoiceFromQuoteAction(QUOTES.fractional.id);
  assert.equal(result.error, null);

  const source = QUOTES.fractional.lines;
  const expectedTotal = quoteTotalCents(source);
  assert.equal(expectedTotal, 1900);
  const invoice = store.invoices[0];
  assert.deepEqual(
    invoice.lines.map((line) => ({
      description: line.description,
      quantity: line.quantity,
      unitPriceCents: line.unitPriceCents,
      amountCents: line.amountCents,
    })),
    [
      { description: "Half hour", quantity: 1.5, unitPriceCents: 999, amountCents: 1499 },
      { description: "Delivery", quantity: 1, unitPriceCents: 401, amountCents: 401 },
    ],
  );
  assert.equal(
    invoice.lines.reduce((sum, line) => sum + line.amountCents, 0),
    expectedTotal,
  );
  assert.equal(invoice.totalCents, expectedTotal);
});

test("two fast presses make one invoice", async () => {
  const [left, right] = await Promise.all([
    makeInvoiceFromQuoteAction(QUOTES.sent.id),
    makeInvoiceFromQuoteAction(QUOTES.sent.id),
  ]);
  assert.equal(store.invoices.length, 1, "one quote makes one invoice");
  assert.ok(left.id, JSON.stringify(left));
  assert.equal(right.id, left.id, "both presses point at the same invoice");
  assert.equal(right.number, left.number);

  const refused = [left, right].filter((result) => result.error);
  assert.equal(refused.length, 1);
  assert.equal(refused[0].error, INVOICE_REFUSED.alreadyInvoiced);
  assert.equal(refused[0].existing, true);
  assert.equal(activityCalls.length, 1, "one activity row for the one invoice");
});

test("a draft quote refusal from the database says the quote is not accepted, without Try again", async () => {
  store.failNextCreate(
    new AppError("CRM_VALIDATION_FAILED", {
      detail: { thrown: "CRM_VALIDATION_FAILED: only an accepted or sent quote can be invoiced" },
    }),
  );
  const result = await makeInvoiceFromQuoteAction(QUOTES.accepted.id);
  assert.equal(result.error, INVOICE_REFUSED.notAccepted);
  assert.equal(result.id, undefined);
  assert.doesNotMatch(result.error, /try again/i);
  assert.equal(store.invoices.length, 0);
});

test("an already-invoiced refusal from the database names the invoice, without Try again", async () => {
  store.failNextCreate(
    new AppError("CRM_VALIDATION_FAILED", {
      detail: { thrown: "CRM_VALIDATION_FAILED: that quote already has an invoice" },
    }),
  );
  const result = await makeInvoiceFromQuoteAction(QUOTES.sent.id);
  assert.equal(result.error, INVOICE_REFUSED.alreadyInvoiced);
  assert.doesNotMatch(result.error, /try again/i);
  assert.equal(store.invoices.length, 0);
});

test("a quote outside the business refusal says so plainly, without Try again", async () => {
  store.failNextCreate(
    new AppError("CRM_VALIDATION_FAILED", {
      detail: { thrown: "CRM_VALIDATION_FAILED: that quote is not in this business" },
    }),
  );
  const result = await makeInvoiceFromQuoteAction(QUOTES.accepted.id);
  assert.equal(result.error, INVOICE_REFUSED.quoteNotFound);
  assert.doesNotMatch(result.error, /try again/i);
});

test("a missing currency column says the business is missing a setting, without Try again", async () => {
  store.failNextCreate(
    new AppError("CRM_DATA_FAILED", {
      detail: { thrown: 'column "currency_code" does not exist', databaseCode: "42703" },
    }),
  );
  const result = await makeInvoiceFromQuoteAction(QUOTES.accepted.id);
  assert.equal(result.error, INVOICE_REFUSED.setup);
  assert.doesNotMatch(result.error, /try again/i);
  assert.equal(store.invoices.length, 0);
});

test("a missing function in the schema cache says the business setup is incomplete, without Try again", async () => {
  store.failNextCreate(
    new AppError("CRM_DATA_FAILED", {
      detail: {
        thrown:
          "Could not find the function public.create_invoice_from_quote(p_due_date, p_issue_date, p_quote, p_tenant) in the schema cache",
        databaseCode: "PGRST202",
      },
    }),
  );
  const result = await makeInvoiceFromQuoteAction(QUOTES.accepted.id);
  assert.equal(result.error, INVOICE_REFUSED.setup);
  assert.doesNotMatch(result.error, /try again/i);
});

test("a missing database permission says the business setup is incomplete, without Try again", async () => {
  store.failNextCreate(
    new AppError("CRM_DATA_FAILED", {
      detail: {
        thrown: "permission denied for function create_invoice_from_quote",
        databaseCode: "42501",
      },
    }),
  );
  const result = await makeInvoiceFromQuoteAction(QUOTES.accepted.id);
  assert.equal(result.error, INVOICE_REFUSED.setup);
  assert.doesNotMatch(result.error, /try again/i);
});

test("a read-only business refusal names the slot, without Try again", async () => {
  store.failNextCreate(
    new AppError("CRM_DATA_FAILED", {
      detail: {
        thrown: "CRM_BUSINESS_READ_ONLY: This business is read-only until a slot is added.",
        databaseCode: "P0001",
      },
    }),
  );
  const result = await makeInvoiceFromQuoteAction(QUOTES.accepted.id);
  assert.equal(result.error, INVOICE_REFUSED.readOnly);
  assert.doesNotMatch(result.error, /try again/i);
});

test("an invoice number clash says the invoice numbering needs a check, without Try again", async () => {
  store.failNextCreate(
    new AppError("CRM_DATA_FAILED", {
      detail: {
        thrown:
          'duplicate key value violates unique constraint "customer_invoices_tenant_number_idx"',
        databaseCode: "23505",
      },
    }),
  );
  const result = await makeInvoiceFromQuoteAction(QUOTES.accepted.id);
  assert.equal(result.error, INVOICE_REFUSED.numbering);
  assert.doesNotMatch(result.error, /try again/i);
});

test("an invoice that was made but cannot be read says so, without Try again", async () => {
  store.failNextCreate(
    new AppError("CRM_DATA_FAILED", {
      detail: { stage: "invoice-read", reason: "invoice-not-readable" },
    }),
  );
  const result = await makeInvoiceFromQuoteAction(QUOTES.accepted.id);
  assert.equal(result.error, INVOICE_REFUSED.notReadable);
  assert.doesNotMatch(result.error, /try again/i);
});

test("invalid invoice dates refusal explains the dates, without Try again", async () => {
  store.failNextCreate(
    new AppError("CRM_VALIDATION_FAILED", {
      detail: { thrown: "CRM_VALIDATION_FAILED: the due day cannot be before the issue day" },
    }),
  );
  const result = await makeInvoiceFromQuoteAction(QUOTES.accepted.id);
  assert.equal(result.error, INVOICE_REFUSED.badDates);
  assert.doesNotMatch(result.error, /try again/i);
});

test("an unknown database refusal keeps the plain Try again fallback", async () => {
  store.failNextCreate(
    new AppError("CRM_DATA_FAILED", {
      detail: { thrown: "some unexpected database failure", databaseCode: "XX000" },
    }),
  );
  const result = await makeInvoiceFromQuoteAction(QUOTES.accepted.id);
  assert.equal(result.error, INVOICE_MAKE.failed);
  assert.match(result.error, /Try again/);
});

test("the database, page, button, timeline and help copy carry the one-invoice rules", () => {
  const migration = readFileSync(
    "supabase/migrations/20261221090000_quote_invoice_once.sql",
    "utf8",
  );
  assert.match(migration, /for update/);
  assert.match(migration, /that quote already has an invoice/);
  assert.match(migration, /v_quote\.status not in \('accepted', 'sent'\)/);
  assert.match(migration, /a declined quote cannot be invoiced/);
  assert.match(migration, /l\.description,\s*l\.quantity,\s*l\.unit_price_cents/);
  assert.match(migration, /round\(l\.quantity \* l\.unit_price_cents\)/);
  assert.match(migration, /coalesce\(sum\(amount_cents\), 0\)/);
  assert.match(migration, /v_quote\.number, 'draft'/);

  const button = readFileSync("components/client/invoices/MakeInvoiceButton.tsx", "utf8");
  assert.match(button, /min-h-11/);
  assert.match(button, /INVOICE_MAKE\.confirm/);
  assert.match(button, /INVOICE_MAKE\.loading/);
  assert.match(button, /ConfirmDialog/);
  assert.match(button, /router\.push\(`\/invoices\/\$\{result\.id\}`\)/);

  const page = readFileSync("app/(client)/quotes/[id]/page.tsx", "utf8");
  assert.match(page, /getInvoiceForQuote/);
  assert.match(page, /data\.status === "accepted"/);
  assert.match(page, /data\.status === "sent"/);
  assert.match(page, /needsConfirm=\{data\.status === "sent"\}/);
  assert.match(page, /INVOICE_MAKE\.existing/);
  assert.match(page, /Invoice made:/);
  assert.ok(page.includes(INVOICE_MAKE.confirm) === false, "the button owns the confirm copy");

  const timeline = readFileSync("lib/db/contact-timeline.ts", "utf8");
  assert.match(timeline, /\.from\("customer_invoices"\)/);
  assert.ok(timeline.includes('.eq("contact_id", contactId)'));
  assert.ok(timeline.includes("INVOICE_STATE[row.state]"));

  const guides = readFileSync("lib/guides-content.ts", "utf8");
  const start = guides.indexOf('slug: "quotes"');
  const end = guides.indexOf('slug: "quotes-page"', start);
  assert.ok(start > 0 && end > start);
  const article = guides.slice(start, end);
  assert.ok(article.includes("Make an invoice"));
  assert.ok(article.includes("This quote has not been accepted yet. Make an invoice anyway?"));
  assert.ok(article.includes("This quote already has an invoice."));
  assert.ok(article.includes("Invoice made:"));
});
