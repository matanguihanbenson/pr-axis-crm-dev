import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

mock.module("server-only", () => ({}));
mock.module("@/lib/db/limits", () => ({
  planLimitRefusal: async () => null,
  planFeatureRefusal: async () => null,
}));
mock.module("@/lib/invoice-pdf", () => ({
  buildInvoiceAttachment: async () => null,
}));
mock.module("@/lib/db/activity", () => ({
  AUTOMATIC_ACTOR: { userId: null, name: "Automatic" },
  recordActivity: async () => {},
}));

let currentState;

mock.module("@/lib/db/customer-invoice-links", () => ({
  getCustomerInvoiceForSend: async (_admin, tenantId, invoiceId) => {
    const invoice = currentState?.invoices.get(invoiceId);
    if (!invoice || invoice.tenantId !== tenantId) return { ok: true, data: null };
    return { ok: true, data: invoice };
  },
  claimCustomerInvoiceSend: async () => ({ ok: true, data: true }),
  releaseCustomerInvoiceSend: async () => {},
  markCustomerInvoiceSent: async () => ({ ok: true, data: true }),
}));

mock.module("@/lib/mail/invoice-send", () => ({
  newInvoiceToken: () => "a".repeat(48),
  sendInvoiceReminderMail: async (_admin, input) => {
    currentState.mailCalls.push(input);
    return currentState.mailOutcome ?? { ok: true, messageId: "msg-1" };
  },
}));

const {
  INVOICE_REMINDER,
  contactReminderRefusal,
  hasRecentManualReminder,
  reminderConfirmText,
  reminderHistoryRows,
} = await import("@/lib/invoice-reminders");
const { invoiceMoneyWords } = await import("@/lib/invoice-words");
const { sendCustomerInvoiceReminder } = await import("@/lib/invoice-reminder-send");
const { InvoiceReminders } = await import(
  "@/components/client/invoices/InvoiceReminders"
);

function makeInvoice(overrides = {}) {
  return {
    tenantId: "tenant-a",
    id: "inv-1",
    number: "INV-0042",
    state: "sent",
    token: "b".repeat(48),
    contactId: "contact-1",
    contactName: "Paying Client",
    contactEmail: "buyer@example.com",
    companyName: null,
    issueDate: "2026-12-01",
    dueDate: "2026-12-18",
    currency: "USD",
    note: null,
    totalCents: 150000,
    paidCents: 50000,
    owedCents: 100000,
    brand: {
      businessName: "Ana Co",
      logoUrl: null,
      theme: "classic",
      mode: "light",
    },
    lines: [],
    ...overrides,
  };
}

function fakeAdmin(state) {
  function from(table) {
    const call = {
      table,
      filters: [],
      orders: [],
      limit: null,
      mode: "select",
      insertRow: null,
      updatePatch: null,
    };
    const chain = {
      select() {
        return chain;
      },
      insert(row) {
        call.mode = "insert";
        call.insertRow = row;
        return chain;
      },
      update(patch) {
        call.mode = "update";
        call.updatePatch = patch;
        return chain;
      },
      delete() {
        call.mode = "delete";
        return chain;
      },
      eq(column, value) {
        call.filters.push(["eq", column, value]);
        return chain;
      },
      in(column, values) {
        call.filters.push(["in", column, values]);
        return chain;
      },
      is(column, value) {
        call.filters.push(["is", column, value]);
        return chain;
      },
      order(column, options) {
        call.orders.push([column, options]);
        return chain;
      },
      limit(count) {
        call.limit = count;
        return chain;
      },
      maybeSingle() {
        return Promise.resolve(runSingle());
      },
      single() {
        return Promise.resolve(runSingle());
      },
      then(resolve, reject) {
        return Promise.resolve(runMany()).then(resolve, reject);
      },
    };

    function tableRows() {
      if (table === "tenants") return [state.tenant];
      if (table === "contacts") return [...state.contacts.values()];
      if (table === "customer_invoices") return [...state.invoices.values()];
      if (table === "customer_invoice_reminders") return state.reminders;
      return [];
    }

    function matches(row) {
      return call.filters.every(([op, column, value]) => {
        if (op === "eq") return row[column] === value;
        if (op === "in") return value.includes(row[column]);
        if (op === "is") return value === null ? row[column] == null : row[column] === value;
        return true;
      });
    }

    function selectedRows() {
      let rows = tableRows().filter(matches);
      for (const [column, options] of call.orders) {
        rows = rows.slice().sort((left, right) => {
          const leftValue = left[column] ?? "";
          const rightValue = right[column] ?? "";
          const order = String(leftValue).localeCompare(String(rightValue));
          return options?.ascending ? order : -order;
        });
      }
      if (call.limit != null) rows = rows.slice(0, call.limit);
      return rows;
    }

    function runSingle() {
      if (call.mode === "insert") {
        if (table === "customer_invoice_reminders") {
          const duplicate = state.reminders.some(
            (row) =>
              row.invoice_id === call.insertRow.invoice_id &&
              row.stage === "manual" &&
              row.status === "queued",
          );
          if (duplicate) return { data: null, error: { code: "23505" } };
        }
        const row = { ...call.insertRow, id: `reminder-${state.reminders.length + 1}` };
        if (table === "customer_invoice_reminders") state.reminders.push(row);
        return { data: { id: row.id }, error: null };
      }
      if (call.mode === "update") {
        const rows = selectedRows();
        for (const row of rows) Object.assign(row, call.updatePatch);
        return { data: rows[0] ?? null, error: null };
      }
      if (call.mode === "delete") {
        if (table === "customer_invoice_reminders") {
          state.reminders = state.reminders.filter((row) => !matches(row));
        }
        return { data: null, error: null };
      }
      return { data: selectedRows()[0] ?? null, error: null };
    }

    function runMany() {
      if (call.mode === "update") {
        const rows = selectedRows();
        for (const row of rows) Object.assign(row, call.updatePatch);
        return { data: rows, error: null };
      }
      if (call.mode === "delete") return runSingle();
      return { data: selectedRows(), error: null };
    }

    return chain;
  }
  return { from };
}

const NOW = new Date("2026-12-21T08:00:00.000Z");

function freshState(overrides = {}) {
  const invoice = makeInvoice(overrides.invoice);
  const contact = overrides.contact ?? {
    id: "contact-1",
    tenant_id: "tenant-a",
    email: "buyer@example.com",
    tags: [],
  };
  currentState = {
    tenant: {
      id: "tenant-a",
      business_name: "Ana Co",
      logo_url: null,
      theme: "classic",
      mode: "light",
      currency_code: "USD",
      status: "active",
      deleted_at: null,
    },
    invoices: new Map([[invoice.id, invoice]]),
    contacts: new Map([[contact.id, contact]]),
    reminders: overrides.reminders ?? [],
    mailCalls: [],
    mailOutcome: overrides.mailOutcome,
  };
  return { state: currentState, admin: fakeAdmin(currentState), invoice };
}

async function sendNow(admin, invoice, overrides = {}) {
  return sendCustomerInvoiceReminder(admin, {
    tenantId: "tenant-a",
    invoiceId: invoice.id,
    day: "2026-12-21",
    from: "billing@pr-axis.test",
    actorId: "user-1",
    now: overrides.now ?? NOW,
  });
}

test("the confirm text names the amount still owed rather than the full total", () => {
  const totalCents = 150000;
  const paidCents = 50000;
  const owedCents = totalCents - paidCents;
  const text = reminderConfirmText(
    invoiceMoneyWords(owedCents, "USD"),
    "buyer@example.com",
  );
  assert.equal(text, "Send a reminder for $1,000 to buyer@example.com?");
  assert.equal(text.includes("$1,500"), false);
  assert.equal(INVOICE_REMINDER.confirm("$450", "buyer@example.com"), "Send a reminder for $450 to buyer@example.com?");
});

test("bounced and unsubscribed contacts refuse plainly", () => {
  assert.equal(
    contactReminderRefusal({ email: "buyer@example.com", tags: ["bounced"] }),
    INVOICE_REMINDER.bounced,
  );
  assert.equal(
    contactReminderRefusal({ email: "buyer@example.com", tags: ["Unsubscribed"] }),
    INVOICE_REMINDER.unsubscribed,
  );
  assert.equal(contactReminderRefusal({ email: null, tags: [] }), INVOICE_REMINDER.noEmail);
  assert.equal(contactReminderRefusal({ email: "buyer@example.com", tags: ["vip"] }), null);
});

test("the history keeps at most three newest reminders with hand and automatic labels", () => {
  const rows = [
    { id: "r1", stage: "manual", sentAt: "2026-12-18T08:00:00.000Z" },
    { id: "r2", stage: "auto_3_days", sentAt: "2026-12-19T08:00:00.000Z" },
    { id: "r3", stage: "manual", sentAt: "2026-12-20T08:00:00.000Z" },
    { id: "r4", stage: "auto_3_days", sentAt: "2026-12-21T08:00:00.000Z" },
    { id: "r5", stage: "manual", sentAt: "2026-12-17T08:00:00.000Z" },
  ];
  const history = reminderHistoryRows(rows);
  assert.equal(history.length, 3);
  assert.deepEqual(
    history.map((row) => row.id),
    ["r4", "r3", "r2"],
  );
  assert.equal(history[0].stageWords, "Sent by automatic schedule");
  assert.equal(history[1].stageWords, "Sent by hand");

  const html = renderToStaticMarkup(
    createElement(InvoiceReminders, {
      reminders: rows.map((row) => ({
        ...row,
        reminderDay: row.sentAt.slice(0, 10),
        toEmail: "buyer@example.com",
        createdBy: null,
      })),
      sentCount: 5,
      lastSentAt: "2026-12-21T08:00:00.000Z",
      timeZone: "UTC",
    }),
  );
  assert.match(html, /Last reminder: Dec 21, 8:00 AM\./);
  assert.match(html, /Sent by hand/);
  assert.match(html, /Sent by automatic schedule/);
  assert.equal((html.match(/<li/g) ?? []).length, 3);
});

test("one hand-sent reminder is refused inside ten minutes and allowed at ten minutes", () => {
  const rows = [
    {
      status: "sent",
      stage: "manual",
      sent_at: "2026-12-21T07:55:00.000Z",
      created_at: "2026-12-21T07:55:00.000Z",
    },
  ];
  assert.equal(hasRecentManualReminder(rows, NOW), true);
  assert.equal(
    hasRecentManualReminder(rows, new Date("2026-12-21T08:05:00.000Z")),
    false,
  );
});

test("the server refuses paid, void, foreign, no-address, repeat and paused mail", async () => {
  {
    const { state, admin, invoice } = freshState({ invoice: { state: "paid", owedCents: 0 } });
    const result = await sendNow(admin, invoice);
    assert.equal(result.ok, false);
    assert.equal(result.error, INVOICE_REMINDER.paid);
    assert.equal(state.mailCalls.length, 0);
    assert.equal(state.reminders.length, 0);
  }
  {
    const { state, admin, invoice } = freshState({ invoice: { state: "void", owedCents: 0 } });
    const result = await sendNow(admin, invoice);
    assert.equal(result.ok, false);
    assert.equal(result.error, INVOICE_REMINDER.void);
    assert.equal(state.mailCalls.length, 0);
    assert.equal(state.reminders.length, 0);
  }
  {
    const { state, admin, invoice } = freshState({
      invoice: { tenantId: "tenant-b" },
    });
    const result = await sendNow(admin, invoice);
    assert.equal(result.ok, false);
    assert.equal(result.error, INVOICE_REMINDER.notFound);
    assert.equal(state.mailCalls.length, 0);
    assert.equal(state.reminders.length, 0);
  }
  {
    const { state, admin, invoice } = freshState({
      invoice: { contactEmail: null },
      contact: {
        id: "contact-1",
        tenant_id: "tenant-a",
        email: null,
        tags: [],
      },
    });
    const result = await sendNow(admin, invoice);
    assert.equal(result.ok, false);
    assert.equal(result.error, INVOICE_REMINDER.noEmail);
    assert.equal(state.mailCalls.length, 0);
    assert.equal(state.reminders.length, 0);
  }
  {
    const doneAt = new Date(NOW.getTime() - 5 * 60 * 1000).toISOString();
    const { state, admin, invoice } = freshState({
      reminders: [
        {
          id: "recent",
          tenant_id: "tenant-a",
          invoice_id: "inv-1",
          stage: "manual",
          reminder_day: "2026-12-21",
          to_email: "buyer@example.com",
          status: "sent",
          sent_at: doneAt,
          created_at: doneAt,
        },
      ],
    });
    const result = await sendNow(admin, invoice);
    assert.equal(result.ok, false);
    assert.equal(result.error, INVOICE_REMINDER.tooSoon);
    assert.equal(state.mailCalls.length, 0);
    assert.equal(state.reminders.length, 1);
  }
  {
    const { state, admin, invoice } = freshState({
      mailOutcome: { ok: false, reason: "paused", message: "Mail is paused." },
    });
    const result = await sendNow(admin, invoice);
    assert.equal(result.ok, false);
    assert.equal(result.error, INVOICE_REMINDER.mailPaused);
    assert.equal(state.mailCalls.length, 1);
    assert.equal(state.reminders.length, 0, "a paused send removes its claim");
  }
  {
    const { state, admin, invoice } = freshState({
      contact: {
        id: "contact-1",
        tenant_id: "tenant-a",
        email: "buyer@example.com",
        tags: ["unsubscribed"],
      },
    });
    const result = await sendNow(admin, invoice);
    assert.equal(result.ok, false);
    assert.equal(result.error, INVOICE_REMINDER.unsubscribed);
    assert.equal(state.mailCalls.length, 0);
  }
});
