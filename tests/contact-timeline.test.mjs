import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

mock.module("server-only", () => ({}));

const { getContactTimelinePage } = await import("@/lib/db/contact-timeline");
const {
  CONTACT_STORY_EMPTY,
  contactStoryDayLabel,
  contactStoryLimit,
  groupContactStory,
  sortContactStory,
} = await import("@/lib/contact-story");

const NOW = new Date("2026-12-21T12:00:00.000Z");
const TODAY = "2026-12-21";
const FEATURES = {
  hasMessages: true,
  hasPipeline: true,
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
const CONTACT_B = {
  ...CONTACT_A,
  id: "p2",
  tenant_id: "tenant-b",
  name: "Other Business Person",
};
const CONTACT_MANY = {
  ...CONTACT_A,
  id: "p3",
  name: "Many Events",
  notes: null,
};

const DATASET = {
  contacts: [CONTACT_A, CONTACT_B, CONTACT_MANY],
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
  opportunities: [
    {
      id: "d1",
      tenant_id: "tenant-a",
      contact_id: "p1",
      title: "Kitchen job",
      value_amount: 500,
      value_currency_code: "USD",
      stage_id: "st2",
      pipeline_name: "Sales",
      stage_name: "Won",
      archived_at: null,
      deleted_at: null,
      created_at: "2026-12-10T10:00:00Z",
      updated_at: "2026-12-17T10:00:00Z",
    },
  ],
  opportunity_stage_events: [
    {
      id: "se1",
      tenant_id: "tenant-a",
      contact_id: "p1",
      opportunity_id: "d1",
      to_stage_id: "st2",
      moved_at: "2026-12-17T10:00:00Z",
    },
  ],
  pipeline_stages: [{ id: "st2", tenant_id: "tenant-a", name: "Won" }],
  record_files: [
    {
      id: "f1",
      tenant_id: "tenant-a",
      contact_id: "p1",
      name: "contract.pdf",
      created_at: "2026-12-18T10:00:00Z",
    },
    {
      id: "f-other",
      tenant_id: "tenant-b",
      contact_id: "p1",
      name: "other-business.pdf",
      created_at: "2026-12-21T11:00:00Z",
    },
  ],
  tasks: [{ id: "t1", tenant_id: "tenant-a", title: "Call back", contact_id: "p1" }],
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
  ],
  messages: [
    {
      id: "m1",
      tenant_id: "tenant-a",
      contact_id: "p1",
      direction: "outbound",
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
      subject: "Not a follow-up",
      workflow: "instant_reply",
      sent_at: "2026-12-21T10:00:00Z",
      created_at: "2026-12-21T10:00:00Z",
    },
    {
      id: "m-other",
      tenant_id: "tenant-b",
      contact_id: "p1",
      direction: "outbound",
      subject: "Other business follow-up",
      workflow: "sub-nurture",
      sent_at: "2026-12-21T11:00:00Z",
      created_at: "2026-12-21T11:00:00Z",
    },
  ],
  appointments: [],
  activity_log: [
    {
      id: "a1",
      tenant_id: "tenant-a",
      action: "quote.accepted",
      target_type: "quote",
      target_label: "Q-100",
      created_at: "2026-12-20T12:05:00Z",
    },
    {
      id: "a2",
      tenant_id: "tenant-a",
      action: "invoice.sent",
      target_type: "invoice",
      target_label: "INV-100",
      created_at: "2026-12-19T10:01:00Z",
    },
    {
      id: "a3",
      tenant_id: "tenant-a",
      action: "payment.recorded",
      target_type: "invoice",
      target_label: "INV-100",
      created_at: "2026-12-20T15:05:00Z",
    },
    {
      id: "a-other",
      tenant_id: "tenant-b",
      action: "quote.accepted",
      target_type: "quote",
      target_label: "Q-900",
      created_at: "2026-12-21T10:35:00Z",
    },
  ],
};

function pathValue(row, path) {
  return path.split(".").reduce((value, key) => (value == null ? undefined : value[key]), row);
}

/**
 * A small fake of the Supabase query builder. It applies every filter the
 * reader sends, so a missing tenant filter would leak rows into the result.
 */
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
    if (call.table === "tasks") {
      rows = rows.map((task) => ({
        ...task,
        contact_id: task.contact_id ?? null,
      }));
    }
    for (const filter of call.filters) {
      const [kind, column, ...rest] = filter;
      if (kind === "eq") {
        const expected = rest[0];
        rows = rows.filter((row) => pathValue(row, column) === expected);
      } else if (kind === "in") {
        const expected = rest[0];
        rows = rows.filter((row) => expected.includes(pathValue(row, column)));
      } else if (kind === "is") {
        const expected = rest[0];
        rows = rows.filter((row) => (pathValue(row, column) ?? null) === expected);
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

function manyFiles() {
  const files = [];
  for (let index = 0; index < 25; index += 1) {
    files.push({
      id: `bulk-${index}`,
      tenant_id: "tenant-a",
      contact_id: "p3",
      name: `file-${index}.pdf`,
      created_at: new Date(Date.UTC(2026, 11, 1, 10, index)).toISOString(),
    });
  }
  return { ...DATASET, record_files: [...DATASET.record_files, ...files] };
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

test("rows are newest first and cover every story kind with plain lines and amounts", async () => {
  const { result } = await read();
  assert.equal(result.ok, true, JSON.stringify(result));
  if (!result.ok || !result.data) return;
  const { entries } = result.data;

  assert.deepEqual(
    entries.map((entry) => entry.key),
    [
      `note-p1`,
      "quote-sent-q2",
      "payment-inv1-pay1",
      "quote-answer-q1",
      "quote-sent-q1",
      "invoice-sent-inv1",
      "file-f1",
      "deal-moved-se1",
      "followup-done-h1",
      "followup-sent-m1",
    ],
    "newest first, each event once, unrelated email and other-business rows left out",
  );

  const byKey = Object.fromEntries(entries.map((entry) => [entry.key, entry]));
  assert.equal(byKey["note-p1"].line, "Note added: Asked about the Tuesday slot.");
  assert.equal(byKey["note-p1"].href, "/contacts/p1#contact-note");
  assert.equal(byKey["quote-sent-q2"].line, "Quote Q-200 sent: Patio");
  assert.equal(byKey["quote-sent-q2"].amountCents, 25000);
  assert.equal(byKey["quote-sent-q2"].href, "/quotes/q2");
  assert.equal(byKey["quote-answer-q1"].line, "Quote Q-100 accepted: Kitchen remodel");
  assert.equal(byKey["quote-answer-q1"].amountCents, 100000);
  assert.equal(byKey["quote-answer-q1"].href, "/quotes/q1");
  assert.equal(byKey["invoice-sent-inv1"].line, "Invoice INV-100 sent");
  assert.equal(byKey["invoice-sent-inv1"].amountCents, 50000);
  assert.equal(byKey["invoice-sent-inv1"].href, "/invoices/inv1");
  assert.equal(byKey["payment-inv1-pay1"].line, "Payment received on invoice INV-100");
  assert.equal(byKey["payment-inv1-pay1"].amountCents, 20000);
  assert.equal(byKey["payment-inv1-pay1"].href, "/invoices/inv1");
  assert.equal(byKey["followup-sent-m1"].line, "Follow-up sent: Checking in");
  assert.equal(byKey["followup-sent-m1"].href, "/messages?c=p1");
  assert.equal(byKey["followup-sent-m1"].amountCents, null);
  assert.equal(byKey["followup-done-h1"].line, "Follow-up done: Call back");
  assert.equal(byKey["followup-done-h1"].href, "/tasks/t1");
  assert.equal(byKey["file-f1"].line, "File added: contract.pdf");
  assert.equal(byKey["file-f1"].href, "/files/f1");
  assert.equal(byKey["deal-moved-se1"].line, "Deal moved to Won: Kitchen job");
  assert.equal(byKey["deal-moved-se1"].amountCents, 500);
  assert.equal(byKey["deal-moved-se1"].href, "/pipeline/d1");

  for (const key of ["a1", "a2", "a3"]) {
    assert.equal(
      entries.some((entry) => entry.key === `activity-${key}`),
      false,
      `activity log row ${key} does not duplicate the record row`,
    );
  }
  assert.equal(result.data.hasMore, false);
  assert.equal(result.data.page, 1);
  assert.equal(result.data.today, TODAY);
});

test("rows group under Today, Yesterday and then the date", () => {
  const entries = [
    { key: "a", kind: "note", at: "2026-12-21T09:00:00Z", line: "a", amountCents: null, currency: null, href: null },
    { key: "b", kind: "note", at: "2026-12-20T15:00:00Z", line: "b", amountCents: null, currency: null, href: null },
    { key: "c", kind: "note", at: "2026-12-20T08:00:00Z", line: "c", amountCents: null, currency: null, href: null },
    { key: "d", kind: "note", at: "2026-12-19T08:00:00Z", line: "d", amountCents: null, currency: null, href: null },
  ];
  const groups = groupContactStory(entries, "UTC", TODAY);
  assert.deepEqual(
    groups.map((group) => [group.label, group.entries.map((entry) => entry.key)]),
    [
      ["Today", ["a"]],
      ["Yesterday", ["b", "c"]],
      ["Dec 19, 2026", ["d"]],
    ],
  );
  assert.equal(contactStoryDayLabel("2026-12-21", TODAY), "Today");
  assert.equal(contactStoryDayLabel("2026-12-20", TODAY), "Yesterday");
  assert.equal(contactStoryDayLabel("2026-12-19", TODAY), "Dec 19, 2026");
  assert.deepEqual(
    sortContactStory([
      { key: "old", kind: "note", at: "2026-12-19T08:00:00Z", line: "old", amountCents: null, currency: null, href: null },
      { key: "new", kind: "note", at: "2026-12-21T08:00:00Z", line: "new", amountCents: null, currency: null, href: null },
    ]).map((entry) => entry.key),
    ["new", "old"],
  );
});

test("the server returns the newest 20 rows and Show older asks for the next 20", async () => {
  const dataset = manyFiles();
  const first = await read({ page: 1, limit: 20 }, dataset, "tenant-a", "p3");
  assert.equal(first.result.ok, true);
  if (!first.result.ok || !first.result.data) return;
  assert.equal(first.result.data.entries.length, 20);
  assert.equal(first.result.data.hasMore, true);
  assert.equal(first.result.data.page, 1);
  assert.equal(first.result.data.entries[0].key, "file-bulk-24");
  assert.equal(first.result.data.entries[19].key, "file-bulk-5");
  assert.equal(first.queries.every((call) => call.limit == null || call.limit <= 500), true);

  const second = await read({ page: 2, limit: 40 }, dataset, "tenant-a", "p3");
  assert.equal(second.result.ok, true);
  if (!second.result.ok || !second.result.data) return;
  assert.equal(second.result.data.page, 2);
  assert.equal(second.result.data.entries.length, 25);
  assert.equal(second.result.data.hasMore, false);
  assert.equal(second.result.data.entries.at(-1)?.key, "file-bulk-0");
  assert.equal(new Set(second.result.data.entries.map((entry) => entry.key)).size, 25);

  assert.deepEqual(contactStoryLimit(undefined), { page: 1, limit: 20 });
  assert.deepEqual(contactStoryLimit(2), { page: 2, limit: 40 });
  assert.deepEqual(contactStoryLimit(1000), { page: 100, limit: 2000 });
});

test("a person with nothing shows the exact empty line and no action cells", async () => {
  const dataset = {
    ...DATASET,
    contacts: [
      ...DATASET.contacts,
      {
        ...CONTACT_A,
        id: "p-empty",
        name: "Empty Person",
        notes: null,
        updated_at: "2026-12-01T08:00:00Z",
      },
    ],
  };
  const { result } = await read({}, dataset, "tenant-a", "p-empty");
  assert.equal(result.ok, true);
  if (!result.ok || !result.data) return;
  assert.deepEqual(result.data.entries, []);
  assert.equal(CONTACT_STORY_EMPTY, "Nothing has happened with this contact yet.");
  assert.equal(result.data.hasMore, false);
  assert.equal(result.data.actions.nextVisit, null);
  assert.equal(result.data.actions.openInvoiceCount, 0);
  assert.equal(result.data.actions.overdueCount, 0);
});

test("activity log fallback links by stored label and leaves ambiguous labels plain", async () => {
  const dataset = {
    ...DATASET,
    quotes: [
      ...DATASET.quotes,
      {
        id: "q-dup",
        tenant_id: "tenant-a",
        contact_id: "p1",
        number: "Q-DUP",
        title: "Patio",
        status: "sent",
        valid_until: "2026-12-31",
        sent_at: "2026-12-14T08:00:00Z",
        decided_at: null,
        created_at: "2026-12-14T07:00:00Z",
        answer_source: null,
        quote_lines: [],
      },
    ],
    activity_log: [
      ...DATASET.activity_log,
      {
        id: "a-declined",
        tenant_id: "tenant-a",
        action: "quote.declined",
        target_type: "quote",
        target_label: "Q-200",
        created_at: "2026-12-21T11:00:00Z",
      },
      {
        id: "a-ambiguous",
        tenant_id: "tenant-a",
        action: "quote.accepted",
        target_type: "quote",
        target_label: "Patio",
        created_at: "2026-12-21T10:00:00Z",
      },
    ],
  };
  const { result } = await read({}, dataset);
  assert.equal(result.ok, true);
  if (!result.ok || !result.data) return;
  const { entries } = result.data;

  const declined = entries.find((entry) => entry.key === "activity-a-declined");
  assert.ok(declined, "an activity row with no matching quote date still shows");
  assert.equal(declined.line, "Quote Q-200 declined: Patio");
  assert.equal(declined.amountCents, 25000);
  assert.equal(declined.href, "/quotes/q2", "the stored quote number links to the one record");

  const ambiguous = entries.find((entry) => entry.key === "activity-a-ambiguous");
  assert.ok(ambiguous, "an ambiguous label still shows as a plain row");
  assert.equal(ambiguous.line, "Quote Patio accepted");
  assert.equal(ambiguous.href, null, "two quotes with the same title cannot link");
  assert.equal(ambiguous.amountCents, null);
});

test("every read is tenant-scoped and a foreign contact reads nothing", async () => {
  const { result, queries } = await read();
  assert.equal(result.ok, true);
  assert.ok(queries.length > 0);
  for (const call of queries) {
    assert.ok(
      call.filters.some((filter) => filter[0] === "eq" && filter[1] === "tenant_id" && filter[2] === "tenant-a"),
      `${call.table} is filtered by tenant_id`,
    );
  }
  if (!result.ok || !result.data) return;
  const blob = JSON.stringify(result.data);
  for (const marker of ["Other business", "other-business", "INV-900", "Q-900", "Other business task"]) {
    assert.equal(blob.includes(marker), false, `no other-business row for ${marker}`);
  }

  const foreign = await read({}, DATASET, "tenant-a", "p2");
  assert.equal(foreign.result.ok, true);
  if (foreign.result.ok) assert.equal(foreign.result.data, null);
});

test("the reader uses a fixed number of bulk reads and never reads per row", async () => {
  const small = await read({}, DATASET, "tenant-a", "p3");
  const large = await read({ page: 1, limit: 20 }, manyFiles(), "tenant-a", "p3");
  assert.equal(small.result.ok, true);
  assert.equal(large.result.ok, true);
  assert.equal(
    large.queries.length,
    small.queries.length,
    "25 files read with the same number of queries as an empty person",
  );
  assert.equal(
    new Set(large.queries.map((call) => call.table)).size > 1,
    true,
  );
  assert.equal(
    large.queries.filter((call) => call.table === "record_files").length,
    1,
    "one bulk file read serves every row",
  );
  const db = readFileSync("lib/db/contact-timeline.ts", "utf8");
  assert.match(db, /\.from\("record_files"\)[\s\S]*?\.eq\("contact_id", contactId\)[\s\S]*?\.limit\(BULK_LIMIT\)/);
  assert.match(db, /\.from\("task_history"\)[\s\S]*?\.eq\("tasks\.contact_id", contactId\)/);
  assert.match(db, /\.from\("activity_log"\)[\s\S]*?\.eq\("tenant_id", tenantId\)[\s\S]*?\.in\("target_label", labels\)/);
});

test("the Timeline card uses day headings, Show older and the empty line, and the help matches", () => {
  const story = readFileSync("components/client/ContactStory.tsx", "utf8");
  const page = readFileSync("app/(client)/contacts/[id]/page.tsx", "utf8");
  const guides = readFileSync("lib/guides-content.ts", "utf8");
  const start = guides.indexOf('slug: "the-contact-page"');
  const end = guides.indexOf('slug: "the-company-page"', start);
  const article = guides.slice(start, end);

  assert.match(story, /title="Timeline"/);
  assert.match(story, /CONTACT_STORY_EMPTY/);
  assert.match(story, /Show older/);
  assert.match(story, /<h3/);
  assert.match(story, /min-h-11/);
  assert.match(story, /groupContactStory/);
  assert.match(story, /formatDateTime/);
  assert.match(page, /hasTasks,/);
  assert.ok(article.includes("**Timeline**"));
  assert.ok(article.includes("**Show older**"));
  assert.ok(article.includes("**Today**"));
  assert.ok(article.includes("**Yesterday**"));
  assert.ok(article.includes("**Nothing has happened with this contact yet.**"));
  assert.ok(article.includes("**No time on this account yet.**"));
  assert.equal(article.includes("**Customer link**"), false);
});
