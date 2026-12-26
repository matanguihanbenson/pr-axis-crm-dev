import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

mock.module("server-only", () => ({}));

const { getContactTimelinePage } = await import("@/lib/db/contact-timeline");
const { ContactWithPerson } = await import("@/components/client/contacts/ContactWithPerson");
const {
  CONTACT_WITH_PERSON_EMPTY,
  CONTACT_WITH_PERSON_FILTERS,
  buildContactWithPerson,
  contactWithPersonFilter,
  contactWithPersonHref,
  contactWithPersonLabels,
  contactWithPersonLimit,
  filterContactEvents,
  sortContactEvents,
} = await import("@/lib/contact-with-person");

const NOW = new Date("2026-12-21T12:00:00.000Z");
const TODAY = "2026-12-21";
const FEATURES = {
  hasMessages: true,
  hasCalendar: true,
  hasQuotes: true,
  hasInvoices: true,
  hasTasks: true,
};

const CONTACT_A = {
  id: "p1",
  tenant_id: "tenant-a",
  name: "Maria Santos",
  email: "maria@example.com",
  phone: "+15550001",
  source: "manual",
  lifecycle: "won",
  created_at: "2026-12-01T08:00:00Z",
  updated_at: "2026-12-21T09:00:00Z",
  notes: "Asked about the Tuesday slot.",
  deleted_at: null,
  archived_at: null,
  tags: [],
};
const CONTACT_EMPTY = {
  ...CONTACT_A,
  id: "p-empty",
  name: "Empty Person",
  notes: null,
  updated_at: "2026-12-01T08:00:00Z",
};
const CONTACT_MANY = {
  ...CONTACT_A,
  id: "p-many",
  name: "Many Events",
  notes: null,
};
const CONTACT_B = {
  ...CONTACT_A,
  id: "p2",
  tenant_id: "tenant-b",
  name: "Other Business Person",
};

function manyTasks() {
  const tasks = [];
  const history = [];
  for (let index = 0; index < 35; index += 1) {
    const id = `t-${index}`;
    tasks.push({ id, tenant_id: "tenant-a", title: `Task ${index}`, contact_id: "p-many" });
    history.push({
      id: `h-${index}`,
      tenant_id: "tenant-a",
      task_id: id,
      kind: "completed",
      occurred_at: new Date(Date.UTC(2026, 11, 1, 10, index)).toISOString(),
      tasks: { id, title: `Task ${index}`, contact_id: "p-many" },
    });
  }
  return { tasks, task_history: history };
}

const MANY = manyTasks();

const DATASET = {
  contacts: [CONTACT_A, CONTACT_EMPTY, CONTACT_MANY, CONTACT_B],
  quotes: [
    {
      id: "q1",
      tenant_id: "tenant-a",
      contact_id: "p1",
      number: "Q-100",
      title: "Kitchen remodel",
      status: "accepted",
      valid_until: "2026-12-31",
      sent_at: "2026-12-20T08:00:00Z",
      decided_at: "2026-12-20T12:00:00Z",
      created_at: "2026-12-19T08:00:00Z",
      answer_source: "customer",
      quote_lines: [{ quantity: 2, unit_price_cents: 50000 }],
    },
    {
      id: "q2",
      tenant_id: "tenant-a",
      contact_id: "p1",
      number: "Q-200",
      title: "Patio",
      status: "sent",
      valid_until: "2026-12-31",
      sent_at: "2026-12-21T08:00:00Z",
      decided_at: null,
      created_at: "2026-12-20T20:00:00Z",
      answer_source: null,
      quote_lines: [{ quantity: 1, unit_price_cents: 25000 }],
    },
    {
      id: "q3",
      tenant_id: "tenant-a",
      contact_id: "p1",
      number: "Q-300",
      title: "Deck",
      status: "declined",
      valid_until: "2026-12-31",
      sent_at: "2026-12-19T08:00:00Z",
      decided_at: "2026-12-19T14:00:00Z",
      created_at: "2026-12-18T08:00:00Z",
      answer_source: "customer",
      quote_lines: [{ quantity: 1, unit_price_cents: 10000 }],
    },
    {
      id: "q-other",
      tenant_id: "tenant-b",
      contact_id: "p1",
      number: "Q-900",
      title: "Other business quote",
      status: "accepted",
      valid_until: "2026-12-31",
      sent_at: "2026-12-21T10:00:00Z",
      decided_at: "2026-12-21T10:30:00Z",
      created_at: "2026-12-21T09:00:00Z",
      answer_source: "owner",
      quote_lines: [{ quantity: 1, unit_price_cents: 99900 }],
    },
  ],
  customer_invoices: [
    {
      id: "inv1",
      tenant_id: "tenant-a",
      contact_id: "p1",
      number: "INV-100",
      state: "sent",
      currency: "USD",
      total_cents: 50000,
      due_date: "2026-12-15",
      sent_at: "2026-12-19T10:00:00Z",
      paid_at: null,
      created_at: "2026-12-18T10:00:00Z",
      customer_invoice_payments: [
        {
          id: "pay1",
          amount_cents: 20000,
          method: "cash",
          paid_on: "2026-12-20",
          created_at: "2026-12-20T15:00:00Z",
        },
      ],
    },
    {
      id: "inv2",
      tenant_id: "tenant-a",
      contact_id: "p1",
      number: "INV-200",
      state: "paid",
      currency: "USD",
      total_cents: 30000,
      due_date: "2026-12-20",
      sent_at: "2026-12-18T10:00:00Z",
      paid_at: "2026-12-21T11:00:00Z",
      created_at: "2026-12-17T10:00:00Z",
      customer_invoice_payments: [
        {
          id: "pay2",
          amount_cents: 30000,
          method: "card",
          paid_on: "2026-12-21",
          created_at: "2026-12-21T10:30:00Z",
        },
      ],
    },
    {
      id: "inv-other",
      tenant_id: "tenant-b",
      contact_id: "p1",
      number: "INV-900",
      state: "sent",
      currency: "USD",
      total_cents: 70000,
      due_date: "2026-12-30",
      sent_at: "2026-12-21T11:00:00Z",
      paid_at: null,
      created_at: "2026-12-21T11:00:00Z",
      customer_invoice_payments: [],
    },
  ],
  appointments: [
    {
      id: "ap1",
      tenant_id: "tenant-a",
      contact_id: "p1",
      title: "Kitchen visit",
      starts_at: "2026-12-25T10:00:00Z",
      created_at: "2026-12-16T09:00:00Z",
      status: "booked",
      is_test: false,
      staff_name: null,
      price_cents: null,
      deleted_at: null,
      service: null,
    },
    {
      id: "ap-test",
      tenant_id: "tenant-a",
      contact_id: "p1",
      title: "Test booking",
      starts_at: "2026-12-26T10:00:00Z",
      created_at: "2026-12-21T10:45:00Z",
      status: "booked",
      is_test: true,
      staff_name: null,
      price_cents: null,
      deleted_at: null,
      service: null,
    },
    {
      id: "ap-other",
      tenant_id: "tenant-b",
      contact_id: "p1",
      title: "Other business visit",
      starts_at: "2026-12-27T10:00:00Z",
      created_at: "2026-12-21T10:50:00Z",
      status: "booked",
      is_test: false,
      staff_name: null,
      price_cents: null,
      deleted_at: null,
      service: null,
    },
  ],
  tasks: [
    { id: "t1", tenant_id: "tenant-a", title: "Call back", contact_id: "p1" },
    ...MANY.tasks,
  ],
  task_history: [
    {
      id: "h1",
      tenant_id: "tenant-a",
      task_id: "t1",
      kind: "completed",
      occurred_at: "2026-12-16T10:00:00Z",
      tasks: { id: "t1", title: "Call back", contact_id: "p1" },
    },
    {
      id: "h-other",
      tenant_id: "tenant-b",
      task_id: "t1",
      kind: "completed",
      occurred_at: "2026-12-21T11:00:00Z",
      tasks: { id: "t1", title: "Other business task", contact_id: "p1" },
    },
    ...MANY.task_history,
  ],
  messages: [
    {
      id: "m1",
      tenant_id: "tenant-a",
      contact_id: "p1",
      direction: "outbound",
      channel: "email",
      is_test: false,
      subject: "Checking in",
      workflow: "sub-nurture",
      sent_at: "2026-12-15T10:00:00Z",
      created_at: "2026-12-15T10:00:00Z",
    },
    {
      id: "m2",
      tenant_id: "tenant-a",
      contact_id: "p1",
      direction: "outbound",
      channel: "sms",
      is_test: false,
      subject: null,
      workflow: null,
      sent_at: "2026-12-21T10:00:00Z",
      created_at: "2026-12-21T10:00:00Z",
    },
    {
      id: "m3",
      tenant_id: "tenant-a",
      contact_id: "p1",
      direction: "outbound",
      channel: "email",
      is_test: true,
      subject: "Test email",
      workflow: null,
      sent_at: "2026-12-21T10:10:00Z",
      created_at: "2026-12-21T10:10:00Z",
    },
    {
      id: "m-other",
      tenant_id: "tenant-b",
      contact_id: "p1",
      direction: "outbound",
      channel: "email",
      is_test: false,
      subject: "Other business email",
      workflow: null,
      sent_at: "2026-12-21T11:00:00Z",
      created_at: "2026-12-21T11:00:00Z",
    },
  ],
};

function pathValue(row, path) {
  return path.split(".").reduce((value, key) => (value == null ? undefined : value[key]), row);
}

function fakeClient(dataset = DATASET) {
  const queries = [];

  function builder(table) {
    const call = { table, filters: [], orders: [], limit: null, select: "" };
    queries.push(call);
    const chain = {
      select(columns) {
        call.select = columns;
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
      not(column, operator, value) {
        call.filters.push(["not", column, operator, value]);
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
        return Promise.resolve({ data: resolve(call)[0] ?? null, error: null });
      },
      then(resolvePromise, rejectPromise) {
        return Promise.resolve({ data: resolve(call), error: null }).then(
          resolvePromise,
          rejectPromise,
        );
      },
    };
    return chain;
  }

  function resolve(call) {
    if (!(call.table in dataset)) return [];
    let rows = dataset[call.table] ?? [];
    for (const filter of call.filters) {
      const [kind, column, ...rest] = filter;
      if (kind === "eq") {
        rows = rows.filter((row) => pathValue(row, column) === rest[0]);
      } else if (kind === "in") {
        rows = rows.filter((row) => rest[0].includes(pathValue(row, column)));
      } else if (kind === "is") {
        rows = rows.filter((row) => (pathValue(row, column) ?? null) === rest[0]);
      } else if (kind === "not") {
        rows = rows
          .filter((row) => pathValue(row, column) != null)
          .filter((row) => rest[0] !== "is" || pathValue(row, column) !== rest[1]);
      }
    }
    for (const [column, options] of [...call.orders].reverse()) {
      rows = rows.toSorted((left, right) => {
        const leftValue = String(pathValue(left, column) ?? "");
        const rightValue = String(pathValue(right, column) ?? "");
        const gap = leftValue.localeCompare(rightValue);
        return options?.ascending === false ? -gap : gap;
      });
    }
    if (call.limit != null) rows = rows.slice(0, call.limit);
    return rows;
  }

  return { client: { from: builder }, queries };
}

async function read(options = {}, dataset = DATASET, tenantId = "tenant-a", contactId = "p1") {
  const fake = fakeClient(dataset);
  const result = await getContactTimelinePage(fake.client, tenantId, contactId, {
    timeZone: "UTC",
    now: NOW,
    today: TODAY,
    features: FEATURES,
    bookingDetailsAvailable: false,
    ...options,
  });
  return { result, queries: fake.queries };
}

test("known data gives one newest-first row per event with labels, lines, dates and amounts", async () => {
  const first = await read();
  assert.equal(first.result.ok, true, JSON.stringify(first.result));
  if (!first.result.ok || !first.result.data) return;
  assert.equal(first.result.data.total, 14, "the total counts every visible event");
  assert.equal(first.result.data.entries.length, 10, "the first view shows ten rows");
  assert.equal(first.result.data.hasMore, true);

  const { result } = await read({ page: 2 });
  assert.equal(result.ok, true, JSON.stringify(result));
  if (!result.ok || !result.data) return;
  const { entries, total, showMoney, filter } = result.data;

  assert.equal(filter, "all");
  assert.equal(showMoney, true);
  assert.equal(total, 14, "the total counts every visible event");
  assert.equal(entries.length, 14);
  assert.deepEqual(
    entries.map((entry) => entry.key),
    [
      "invoice-paid-inv2",
      "payment-inv2-pay2",
      "note-p1",
      "quote-sent-q2",
      "payment-inv1-pay1",
      "quote-answer-q1",
      "quote-sent-q1",
      "quote-answer-q3",
      "invoice-sent-inv1",
      "quote-sent-q3",
      "invoice-sent-inv2",
      "task-completed-h1",
      "appointment-booked-ap1",
      "email-sent-m1",
    ],
    "newest first; test bookings, SMS, other-business and unrequested event types are left out",
  );

  const byKey = Object.fromEntries(entries.map((entry) => [entry.key, entry]));
  assert.equal(byKey["quote-sent-q2"].label, "Quote sent");
  assert.equal(byKey["quote-sent-q2"].line, "Quote Q-200 sent: Patio");
  assert.equal(byKey["quote-sent-q2"].amountCents, 25000);
  assert.equal(byKey["quote-sent-q2"].href, "/quotes/q2");
  assert.equal(byKey["quote-answer-q1"].label, "Quote accepted");
  assert.equal(byKey["quote-answer-q1"].line, "Quote Q-100 accepted: Kitchen remodel");
  assert.equal(byKey["quote-answer-q3"].label, "Quote declined");
  assert.equal(byKey["quote-answer-q3"].line, "Quote Q-300 declined: Deck");
  assert.equal(byKey["invoice-sent-inv1"].label, "Invoice sent");
  assert.equal(byKey["invoice-sent-inv1"].line, "Invoice INV-100 sent");
  assert.equal(byKey["invoice-sent-inv1"].amountCents, 50000);
  assert.equal(byKey["invoice-paid-inv2"].label, "Invoice paid");
  assert.equal(byKey["invoice-paid-inv2"].line, "Invoice INV-200 paid");
  assert.equal(byKey["invoice-paid-inv2"].amountCents, 30000);
  assert.equal(byKey["payment-inv1-pay1"].label, "Money received");
  assert.equal(byKey["payment-inv1-pay1"].line, "Payment received on invoice INV-100");
  assert.equal(byKey["payment-inv1-pay1"].amountCents, 20000);
  assert.equal(byKey["appointment-booked-ap1"].label, "Appointment booked");
  assert.equal(byKey["appointment-booked-ap1"].line, "Appointment booked: Kitchen visit");
  assert.equal(byKey["appointment-booked-ap1"].at, "2026-12-16T09:00:00Z");
  assert.equal(byKey["appointment-booked-ap1"].href, "/contacts/p1?tab=visits");
  assert.equal(byKey["task-completed-h1"].label, "Task completed");
  assert.equal(byKey["task-completed-h1"].line, "Task completed: Call back");
  assert.equal(byKey["task-completed-h1"].href, "/tasks/t1");
  assert.equal(byKey["email-sent-m1"].label, "Email sent");
  assert.equal(byKey["email-sent-m1"].line, "Email sent: Checking in");
  assert.equal(byKey["email-sent-m1"].href, "/messages?c=p1");
  assert.equal(byKey["note-p1"].label, "Note added");
  assert.equal(byKey["note-p1"].line, "Note added: Asked about the Tuesday slot.");
  assert.equal(byKey["note-p1"].href, "/contacts/p1#contact-note");
  assert.equal(byKey["task-completed-h1"].group, "notes");
  assert.equal(byKey["appointment-booked-ap1"].group, "visits");
  assert.equal(byKey["email-sent-m1"].group, "messages");
  assert.equal(byKey["invoice-paid-inv2"].group, "money");

  const blob = JSON.stringify(result.data);
  for (const marker of [
    "Other business",
    "Q-900",
    "INV-900",
    "Test booking",
    "Test email",
    "Other business task",
  ]) {
    assert.equal(blob.includes(marker), false, `no unrelated row for ${marker}`);
  }
});

test("the list starts at ten and Show more adds twenty each press", async () => {
  const first = await read({ page: 1 }, DATASET, "tenant-a", "p-many");
  assert.equal(first.result.ok, true);
  if (!first.result.ok || !first.result.data) return;
  assert.equal(first.result.data.total, 35);
  assert.equal(first.result.data.entries.length, 10);
  assert.equal(first.result.data.hasMore, true);
  assert.equal(first.result.data.entries[0].line, "Task completed: Task 34");
  assert.equal(first.result.data.entries[9].line, "Task completed: Task 25");

  const second = await read({ page: 2 }, DATASET, "tenant-a", "p-many");
  assert.equal(second.result.ok, true);
  if (!second.result.ok || !second.result.data) return;
  assert.equal(second.result.data.entries.length, 30);
  assert.equal(second.result.data.hasMore, true);
  assert.equal(second.result.data.entries[29].line, "Task completed: Task 5");

  const third = await read({ page: 3 }, DATASET, "tenant-a", "p-many");
  assert.equal(third.result.ok, true);
  if (!third.result.ok || !third.result.data) return;
  assert.equal(third.result.data.entries.length, 35);
  assert.equal(third.result.data.hasMore, false);
  assert.equal(third.result.data.entries.at(-1).line, "Task completed: Task 0");
  assert.equal(new Set(third.result.data.entries.map((entry) => entry.key)).size, 35);

  assert.deepEqual(contactWithPersonLimit(undefined), { page: 1, limit: 10 });
  assert.deepEqual(contactWithPersonLimit(2), { page: 2, limit: 30 });
  assert.deepEqual(contactWithPersonLimit(3), { page: 3, limit: 50 });
  assert.deepEqual(contactWithPersonLimit(1000), { page: 100, limit: 1990 });
});

test("the empty person reads the exact line with an add-note link", async () => {
  const { result } = await read({}, DATASET, "tenant-a", "p-empty");
  assert.equal(result.ok, true);
  if (!result.ok || !result.data) return;
  assert.deepEqual(result.data.entries, []);
  assert.equal(result.data.total, 0);
  assert.equal(result.data.hasMore, false);
  assert.equal(CONTACT_WITH_PERSON_EMPTY, "Nothing has happened with this person yet.");

  const html = renderToStaticMarkup(
    createElement(ContactWithPerson, {
      data: result.data,
      contactId: "p-empty",
      timeZone: "UTC",
    }),
  );
  assert.ok(html.includes("With this person (0)"));
  assert.ok(html.includes("Nothing has happened with this person yet."));
  assert.ok(html.includes("Add a note"));
  assert.ok(html.includes('href="/contacts/p-empty#contact-note"'));
  assert.ok(html.includes("min-h-11"));
  assert.equal(html.includes("shadow-"), false);
  assert.equal(html.includes("Show more"), false);
});

test("a role without money gets no money rows, no amounts and no money chip", async () => {
  const { result } = await read({ canSeeMoney: false });
  assert.equal(result.ok, true);
  if (!result.ok || !result.data) return;
  assert.equal(result.data.showMoney, false);
  assert.equal(result.data.total, 4, "only note, task, appointment and email stay");
  assert.equal(
    result.data.entries.every((entry) => entry.group !== "money"),
    true,
  );
  assert.equal(
    result.data.entries.every((entry) => entry.amountCents === null && entry.currency === null),
    true,
  );
  assert.equal(JSON.stringify(result.data.entries).includes("amountCents\":2"), false);
  assert.deepEqual(
    contactWithPersonLabels(false).map((item) => item.key),
    ["all", "messages", "visits", "notes"],
  );

  const html = renderToStaticMarkup(
    createElement(ContactWithPerson, {
      data: result.data,
      contactId: "p1",
      timeZone: "UTC",
    }),
  );
  assert.ok(html.includes("With this person (4)"));
  for (const forbidden of ["Money", "Invoice", "Quote sent", "$"]) {
    assert.equal(html.includes(forbidden), false, `the hidden money role sees no ${forbidden}`);
  }
  for (const visible of ["Note added", "Task completed", "Appointment booked", "Email sent"]) {
    assert.ok(html.includes(visible), `the hidden money role still sees ${visible}`);
  }
  assert.equal(html.includes('href="/contacts/p1?kind=money'), false);
});

test("the chips filter All, Money, Messages, Visits and Notes, and Show more keeps the chip", async () => {
  assert.deepEqual(
    CONTACT_WITH_PERSON_FILTERS.map((item) => [item.key, item.label]),
    [
      ["all", "All"],
      ["money", "Money"],
      ["messages", "Messages"],
      ["visits", "Visits"],
      ["notes", "Notes"],
    ],
  );
  assert.equal(contactWithPersonFilter("money"), "money");
  assert.equal(contactWithPersonFilter("bogus"), "all");
  assert.equal(contactWithPersonHref("p1"), "/contacts/p1#with-this-person");
  assert.equal(contactWithPersonHref("p1", { filter: "notes", page: 2 }), "/contacts/p1?kind=notes&tl=2#with-this-person");

  const expected = {
    money: 10,
    messages: 1,
    visits: 1,
    notes: 2,
  };
  for (const [filter, total] of Object.entries(expected)) {
    const { result } = await read({ filter });
    assert.equal(result.ok, true);
    if (!result.ok || !result.data) return;
    assert.equal(result.data.filter, filter);
    assert.equal(result.data.total, total, `${filter} chip count`);
    assert.equal(result.data.entries.length, Math.min(10, total));
    assert.equal(result.data.entries.every((entry) => entry.group === filter), true);
  }

  const { result } = await read();
  if (!result.ok || !result.data) return;
  const html = renderToStaticMarkup(
    createElement(ContactWithPerson, {
      data: result.data,
      contactId: "p1",
      timeZone: "UTC",
    }),
  );
  assert.ok(html.includes("With this person (14)"));
  for (const item of CONTACT_WITH_PERSON_FILTERS) {
    const href =
      item.key === "all"
        ? "/contacts/p1#with-this-person"
        : `/contacts/p1?kind=${item.key}#with-this-person`;
    assert.ok(html.includes(`href="${href}"`), `chip ${item.label} links to ${href}`);
    assert.ok(html.includes(`>${item.label}<`), `chip ${item.label} shows`);
  }
  assert.ok(html.includes('aria-label="With this person filters"'));
  assert.ok(html.includes("rounded-control"));
  assert.ok(html.includes("min-h-11"));
  assert.ok(html.includes("Quote sent"));
  assert.ok(html.includes("$250"));
  assert.ok(html.includes("Dec 21, 2026"));
  assert.equal(html.includes("shadow-"), false);

  const many = await read({ filter: "notes" }, DATASET, "tenant-a", "p-many");
  if (!many.result.ok || !many.result.data) return;
  assert.equal(many.result.data.total, 35);
  assert.equal(many.result.data.hasMore, true);
  const manyHtml = renderToStaticMarkup(
    createElement(ContactWithPerson, {
      data: many.result.data,
      contactId: "p-many",
      timeZone: "UTC",
    }),
  );
  assert.ok(manyHtml.includes('href="/contacts/p-many?kind=notes&amp;tl=2#with-this-person"'));
  assert.ok(manyHtml.includes("Show more"));

  const filterEmpty = renderToStaticMarkup(
    createElement(ContactWithPerson, {
      data: {
        ...result.data,
        filter: "visits",
        entries: [],
        total: 0,
        allTotal: 14,
      },
      contactId: "p1",
      timeZone: "UTC",
    }),
  );
  assert.ok(filterEmpty.includes("Nothing here for this filter yet."));
  assert.ok(filterEmpty.includes('href="/contacts/p1#with-this-person"'));
  assert.ok(filterEmpty.includes("Show all"));
});

test("plans gate the records they own and every read stays tenant-scoped", async () => {
  const { result, queries } = await read({
    features: {
      hasMessages: false,
      hasCalendar: false,
      hasQuotes: false,
      hasInvoices: false,
      hasTasks: false,
    },
  });
  assert.equal(result.ok, true);
  if (!result.ok || !result.data) return;
  assert.equal(result.data.entries.length, 1, "only the note remains");
  assert.equal(result.data.entries[0].key, "note-p1");
  const tables = new Set(queries.map((call) => call.table));
  for (const table of ["quotes", "customer_invoices", "task_history", "messages", "appointments"]) {
    assert.equal(tables.has(table), false, `${table} is not read when its plan feature is off`);
  }

  const all = await read();
  assert.equal(all.result.ok, true);
  for (const call of all.queries) {
    assert.ok(
      call.filters.some(
        (filter) => filter[0] === "eq" && filter[1] === "tenant_id" && filter[2] === "tenant-a",
      ),
      `${call.table} is filtered by tenant_id`,
    );
  }
  const foreign = await read({}, DATASET, "tenant-a", "p2");
  assert.equal(foreign.result.ok, true);
  if (foreign.result.ok) assert.equal(foreign.result.data, null);

  const small = await read({}, DATASET, "tenant-a", "p-empty");
  const large = await read({ page: 1 }, DATASET, "tenant-a", "p-many");
  assert.equal(small.result.ok, true);
  assert.equal(large.result.ok, true);
  assert.equal(
    large.queries.length,
    small.queries.length,
    "35 events use the same fixed number of bulk reads as an empty person",
  );
  assert.equal(
    large.queries.filter((call) => call.table === "task_history").length,
    1,
    "one bulk task read serves every row",
  );
});

test("sorting is newest first and filtering never leaks money to a hidden role", () => {
  const entries = [
    {
      key: "old",
      group: "notes",
      label: "Note added",
      at: "2026-12-19T08:00:00Z",
      line: "old",
      amountCents: null,
      currency: null,
      href: null,
    },
    {
      key: "new",
      group: "notes",
      label: "Note added",
      at: "2026-12-21T08:00:00Z",
      line: "new",
      amountCents: null,
      currency: null,
      href: null,
    },
    {
      key: "money",
      group: "money",
      label: "Money received",
      at: "2026-12-20T08:00:00Z",
      line: "Payment received on invoice INV-1",
      amountCents: 5000,
      currency: "USD",
      href: "/invoices/inv-1",
    },
  ];
  assert.deepEqual(
    sortContactEvents(entries).map((entry) => entry.key),
    ["new", "money", "old"],
  );
  const hidden = sortContactEvents(filterContactEvents(entries, "all", false));
  assert.deepEqual(hidden.map((entry) => entry.key), ["new", "old"]);
  assert.equal(hidden.every((entry) => entry.amountCents === null && entry.currency === null), true);
  assert.deepEqual(filterContactEvents(entries, "money", false), []);
  assert.equal(buildContactWithPerson({ entries, canSeeMoney: false }).total, 2);
});

test("the contact page wires one With this person list where the old timeline sat and the help matches", () => {
  const page = readFileSync("app/(client)/contacts/[id]/page.tsx", "utf8");
  const blocks = readFileSync("components/client/ContactPageBlocks.tsx", "utf8");
  const component = readFileSync("components/client/contacts/ContactWithPerson.tsx", "utf8");
  const reader = readFileSync("lib/db/contact-timeline.ts", "utf8");
  const guides = readFileSync("lib/guides-content.ts", "utf8");
  const start = guides.indexOf('slug: "the-contact-page"');
  const end = guides.indexOf('slug: "the-company-page"', start);
  const article = guides.slice(start, end);

  assert.match(page, /import \{ ContactWithPerson \} from "@\/components\/client\/contacts\/ContactWithPerson"/);
  assert.match(page, /<ContactWithPerson/);
  assert.ok(
    page.indexOf("<ContactTabs") < page.indexOf("<ContactWithPerson") &&
      page.indexOf("<ContactWithPerson") < page.indexOf("<ContactPageBlocks"),
    "the list sits below the header details and above the overview blocks and notes",
  );
  assert.match(page, /canSeeMoney: showMoney/);
  assert.match(page, /filter: timelineFilter/);
  assert.match(page, /contactWithPersonFilter\(options\.kind\)/);
  assert.equal(page.includes("ContactRecentActivityCard"), false);
  assert.equal(page.includes("ContactTimelinePanel"), false);
  assert.equal(page.includes("getContactQuoteActivity"), false);
  assert.equal(page.includes("buildContactActivity"), false);
  assert.equal(blocks.includes("contact-activity"), false);
  assert.equal(component.includes("contactWithPersonHref"), true);
  assert.equal(component.includes("shadow-"), false);
  assert.equal(component.includes("min-h-11"), true);
  assert.equal(component.includes("contactWithPersonCopy.heading(data.total)"), true);
  assert.match(reader, /options\.canSeeMoney \?\? true/);
  assert.match(reader, /\.from\("messages"\)[\s\S]*?\.eq\("channel", "email"\)/);
  assert.match(reader, /\.from\("task_history"\)[\s\S]*?\.eq\("tasks\.contact_id", contactId\)/);

  for (const expectedText of [
    "**With this person**",
    "**With this person (34)**",
    "**All**",
    "**Money**",
    "**Messages**",
    "**Visits**",
    "**Notes**",
    "**Show more**",
    "**Nothing has happened with this person yet.**",
    "**Add a note**",
    "**Quote sent**",
    "**Invoice paid**",
    "**Appointment booked**",
    "**Task completed**",
    "**Email sent**",
  ]) {
    assert.ok(article.includes(expectedText), `the contact help says ${expectedText}`);
  }
  assert.equal(article.includes("**Recent money activity**"), false);
  assert.equal(article.includes("**Show older**"), false);
  assert.equal(article.includes("**Nothing has happened with this contact yet.**"), false);
  assert.equal(readFileSync("app/(client)/support/guides/[...slug]/page.tsx", "utf8").includes("HelpArticleNav"), true);
});
