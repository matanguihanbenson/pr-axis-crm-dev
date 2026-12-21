import { beforeEach, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({
  revalidatePath: (path) => revalidated.push(path),
  revalidateTag: () => {},
}));
mock.module("@/lib/automations-hooks", () => ({
  fireAutomationTrigger: async () => {},
  fireVisitReminderRescheduled: async () => {},
}));
mock.module("@/lib/db/contacts", () => ({
  listContactChoices: async () => ({ ok: true, data: [] }),
}));
mock.module("@/app/(client)/quotes/send", () => ({
  sendQuoteToCustomer: async () => ({ status: "failed", message: "Not sent" }),
}));
mock.module("@/lib/mail/test-message", () => ({
  platformFromAddress: () => null,
}));
mock.module("@/lib/supabase/admin", () => ({
  getAdminSupabase: () => null,
}));
const actualErrorsLog = await import("@/lib/errors/log");
mock.module("@/lib/errors/log", () => ({
  ...actualErrorsLog,
  failAction: async () =>
    "The quote was not saved. Reload the page and try again. If it keeps happening, contact pr-axis.",
}));

let currentSession;
let featureCalls = [];
let activityCalls = [];
let revalidated = [];
let serverClient;
let store;
let failLineInsert = false;

mock.module("@/lib/auth/session", () => ({
  getClientSession: async () => currentSession,
  getEnabledFeatureKeys: async () => ["core_crm:quotes"],
  getEnabledModuleIds: async () => ["core_crm"],
}));
mock.module("@/lib/auth/modules", () => ({
  requireFeatureEnabled: async (...args) => featureCalls.push(args),
}));
mock.module("@/lib/supabase/server", () => ({
  getServerSupabase: async () => serverClient,
}));
const actualActivity = await import("@/lib/db/activity");
mock.module("@/lib/db/activity", () => ({
  ...actualActivity,
  recordActivity: async (input) => activityCalls.push(input),
  userActor: (session) => ({
    userId: session.userId,
    name:
      session.profile?.full_name?.trim() || session.email?.trim() || "Team member",
  }),
}));

const { quoteFormInitial } = await import("@/lib/quotes-words");
const { QUOTE_REFUSED } = await import("@/lib/quotes-words");
const { activitySentence } = await import("@/lib/activity");
const { contactStoryLines } = await import("@/lib/contact-story");
const { updateQuoteAction } = await import("@/app/(client)/quotes/actions");

const TENANT_A = {
  id: "tenant-a",
  business_name: "Luz Bakery",
  timezone: "Asia/Manila",
  currency_code: "USD",
};
const CONTACT_ID = "20000000-0000-4000-8000-000000000001";
const SERVICE_ID = "30000000-0000-4000-8000-000000000001";
const DRAFT_ID = "40000000-0000-4000-8000-000000000001";
const SENT_ID = "40000000-0000-4000-8000-000000000002";
const FOREIGN_ID = "40000000-0000-4000-8000-000000000003";
const DRAFT_UPDATED_AT = "2026-12-21T09:00:00.000Z";
const NOT_SAVED =
  "The quote was not saved. Reload the page and try again. If it keeps happening, contact pr-axis.";

const EDIT_INPUT = {
  title: "Brakes, discs and two more pages",
  contactId: CONTACT_ID,
  serviceId: SERVICE_ID,
  validUntil: "2099-12-31",
  note: "Parts arrive on Monday.",
  lines: [
    { description: "Brake pads", quantity: 2, unitPriceCents: 2500 },
    { description: "Labour", quantity: 1.5, unitPriceCents: 10000 },
    { description: "Extra pages", quantity: 2, unitPriceCents: 1500 },
  ],
};

function makeStore() {
  let tick = 0;
  let lineSeq = 0;
  const nextUpdatedAt = () =>
    `2026-12-21T10:00:${String(++tick).padStart(2, "0")}.000Z`;
  const quotes = new Map();
  const quoteLines = [];
  const contacts = new Map();
  const services = new Map();
  const writes = [];

  contacts.set(CONTACT_ID, {
    id: CONTACT_ID,
    tenant_id: "tenant-a",
    name: "Quinn Buyer",
  });
  services.set(SERVICE_ID, {
    id: SERVICE_ID,
    tenant_id: "tenant-a",
    name: "Brake job",
  });

  const base = {
    tenant_id: "tenant-a",
    number: "Q-007",
    title: "Brake work",
    status: "draft",
    valid_until: "2099-12-31",
    note: "Old note.",
    sent_at: null,
    decided_at: null,
    answer_source: null,
    contact_id: CONTACT_ID,
    service_id: SERVICE_ID,
    created_at: "2026-12-20T08:00:00.000Z",
    updated_at: DRAFT_UPDATED_AT,
    token: "a".repeat(48),
    token_used_at: null,
  };
  quotes.set(DRAFT_ID, { ...base, id: DRAFT_ID });
  quoteLines.push(
    {
      id: "line-old-1",
      quote_id: DRAFT_ID,
      description: "Old pads",
      quantity: 1,
      unit_price_cents: 1000,
      position: 0,
    },
    {
      id: "line-old-2",
      quote_id: DRAFT_ID,
      description: "Old labour",
      quantity: 2,
      unit_price_cents: 5000,
      position: 1,
    },
  );

  quotes.set(SENT_ID, {
    ...base,
    id: SENT_ID,
    number: "Q-008",
    title: "Sent work",
    status: "sent",
    sent_at: "2026-12-20T08:00:00.000Z",
    token: "b".repeat(48),
    updated_at: "2026-12-21T09:05:00.000Z",
  });
  quoteLines.push({
    id: "line-sent-1",
    quote_id: SENT_ID,
    description: "Sent line",
    quantity: 1,
    unit_price_cents: 2000,
    position: 0,
  });

  quotes.set(FOREIGN_ID, {
    ...base,
    id: FOREIGN_ID,
    tenant_id: "tenant-b",
    number: "Q-900",
    title: "Their work",
    contact_id: null,
    service_id: null,
    token: "c".repeat(48),
    updated_at: "2026-12-21T09:10:00.000Z",
  });
  quoteLines.push({
    id: "line-foreign-1",
    quote_id: FOREIGN_ID,
    description: "Foreign line",
    quantity: 1,
    unit_price_cents: 9000,
    position: 0,
  });

  function matches(row, filters) {
    return filters.every(([column, value]) => row[column] === value);
  }

  async function execute(state) {
    const action = state.action ?? "select";
    if (action === "select") {
      if (state.table === "quotes") {
        const rows = [...quotes.values()].filter((row) =>
          matches(row, state.filters),
        );
        if (state.select.includes("contact:contacts")) {
          return {
            data: rows.map((row) => ({
              ...row,
              contact: contacts.get(row.contact_id)
                ? {
                    name: contacts.get(row.contact_id).name,
                    company_id: null,
                    company: null,
                  }
                : null,
              service: services.get(row.service_id)
                ? {
                    id: services.get(row.service_id).id,
                    name: services.get(row.service_id).name,
                  }
                : null,
              lines: quoteLines
                .filter((line) => line.quote_id === row.id)
                .map((line) => ({ ...line })),
            })),
            error: null,
          };
        }
        return { data: rows.map((row) => ({ ...row })), error: null };
      }
      if (state.table === "contacts" || state.table === "services") {
        const table = state.table === "contacts" ? contacts : services;
        return {
          data: [...table.values()]
            .filter((row) => matches(row, state.filters))
            .map((row) => ({ ...row })),
          error: null,
        };
      }
      return { data: [], error: null };
    }

    writes.push({
      table: state.table,
      action,
      filters: state.filters,
      payload: state.payload,
    });

    if (action === "insert" && state.table === "quote_lines") {
      if (failLineInsert) {
        return {
          data: null,
          error: { message: "line insert failed", code: "XX000" },
        };
      }
      const rows = Array.isArray(state.payload)
        ? state.payload
        : [state.payload];
      for (const row of rows) {
        lineSeq += 1;
        quoteLines.push({ id: `line-new-${lineSeq}`, ...row });
      }
      return { data: null, error: null };
    }

    if (action === "delete" && state.table === "quote_lines") {
      for (let index = quoteLines.length - 1; index >= 0; index -= 1) {
        if (matches(quoteLines[index], state.filters)) {
          quoteLines.splice(index, 1);
        }
      }
      return { data: null, error: null };
    }

    if (action === "update" && state.table === "quotes") {
      const rows = [...quotes.values()].filter((row) =>
        matches(row, state.filters),
      );
      for (const row of rows) {
        Object.assign(row, state.payload);
        row.updated_at = nextUpdatedAt();
      }
      return { data: rows.map((row) => ({ id: row.id })), error: null };
    }

    return { data: null, error: null };
  }

  function from(table) {
    const state = {
      table,
      action: null,
      select: "",
      filters: [],
      payload: null,
    };
    const api = {
      select(columns) {
        state.select = columns ?? "*";
        if (!state.action) state.action = "select";
        return api;
      },
      insert(payload) {
        state.action = "insert";
        state.payload = payload;
        return api;
      },
      update(payload) {
        state.action = "update";
        state.payload = payload;
        return api;
      },
      delete() {
        state.action = "delete";
        return api;
      },
      eq(column, value) {
        state.filters.push([column, value]);
        return api;
      },
      order() {
        return api;
      },
      limit() {
        return api;
      },
      maybeSingle() {
        return execute(state).then((result) => ({
          data: Array.isArray(result.data) ? (result.data[0] ?? null) : result.data,
          error: result.error,
        }));
      },
      then(onFulfilled, onRejected) {
        return execute(state).then(onFulfilled, onRejected);
      },
    };
    return api;
  }

  return {
    quotes,
    quoteLines,
    contacts,
    services,
    writes,
    client: { from },
  };
}

beforeEach(() => {
  store = makeStore();
  serverClient = store.client;
  failLineInsert = false;
  featureCalls = [];
  activityCalls = [];
  revalidated = [];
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

test("a non-draft quote is refused plainly and nothing is written", async () => {
  for (const status of ["sent", "accepted", "declined"]) {
    store.quotes.get(DRAFT_ID).status = status;
    const result = await updateQuoteAction(
      DRAFT_ID,
      EDIT_INPUT,
      DRAFT_UPDATED_AT,
    );
    assert.equal(result.error, QUOTE_REFUSED.notDraft);
    assert.equal(result.id, undefined);
  }

  store.quotes.get(DRAFT_ID).status = "draft";
  store.quotes.get(DRAFT_ID).valid_until = "2020-01-01";
  const expired = await updateQuoteAction(
    DRAFT_ID,
    EDIT_INPUT,
    DRAFT_UPDATED_AT,
  );
  assert.equal(expired.error, QUOTE_REFUSED.notDraft);
  assert.equal(QUOTE_REFUSED.notDraft, "Only a draft quote can be edited.");

  const sent = await updateQuoteAction(
    SENT_ID,
    EDIT_INPUT,
    store.quotes.get(SENT_ID).updated_at,
  );
  assert.equal(sent.error, QUOTE_REFUSED.notDraft);
  assert.equal(store.quotes.get(SENT_ID).title, "Sent work");
  assert.equal(store.quotes.get(DRAFT_ID).title, "Brake work");
  assert.equal(store.quoteLines.length, 4, "no line is removed or added");
  assert.equal(store.writes.length, 0, "no write is made");
  assert.equal(activityCalls.length, 0);
});

test("a foreign quote is refused plainly and stays untouched", async () => {
  const before = { ...store.quotes.get(FOREIGN_ID) };
  const result = await updateQuoteAction(
    FOREIGN_ID,
    EDIT_INPUT,
    before.updated_at,
  );
  assert.equal(result.error, QUOTE_REFUSED.notFound);
  assert.equal(result.id, undefined);
  assert.deepEqual(store.quotes.get(FOREIGN_ID), before);
  assert.equal(
    store.quoteLines.filter((line) => line.quote_id === FOREIGN_ID).length,
    1,
  );
  assert.equal(store.writes.length, 0);
  assert.equal(activityCalls.length, 0);
});

test("a stale updated time is refused, including a quote sent while the form was open", async () => {
  const stale = await updateQuoteAction(
    DRAFT_ID,
    EDIT_INPUT,
    "2026-12-21T08:00:00.000Z",
  );
  assert.equal(stale.error, "This quote changed. Reload and try again.");
  assert.equal(stale.error, QUOTE_REFUSED.changed);
  assert.equal(store.quotes.get(DRAFT_ID).title, "Brake work");
  assert.equal(store.writes.length, 0);
  assert.equal(activityCalls.length, 0);

  const sentWhileOpen = store.quotes.get(DRAFT_ID);
  sentWhileOpen.status = "sent";
  sentWhileOpen.sent_at = "2026-12-21T09:30:00.000Z";
  sentWhileOpen.updated_at = "2026-12-21T09:30:00.000Z";
  const sent = await updateQuoteAction(DRAFT_ID, EDIT_INPUT, DRAFT_UPDATED_AT);
  assert.equal(sent.error, "This quote changed. Reload and try again.");
  assert.equal(store.writes.length, 0);
  assert.equal(activityCalls.length, 0);
});

test("the form prefill returns the saved values and every line in its saved order", () => {
  const quote = {
    id: DRAFT_ID,
    number: "Q-007",
    title: "Brake work",
    contactId: CONTACT_ID,
    contactName: "Quinn Buyer",
    companyId: null,
    companyName: null,
    createdAt: "2026-12-20T08:00:00.000Z",
    updatedAt: DRAFT_UPDATED_AT,
    serviceId: SERVICE_ID,
    serviceName: "Brake job",
    status: "draft",
    statusWords: "Draft",
    totalCents: 20000,
    validUntil: "2026-12-31",
    sentAt: null,
    expired: false,
    answered: false,
    answerSource: null,
    answeredAt: null,
    decidedAt: null,
    note: "Parts arrive on Monday.",
    lines: [
      {
        id: "line-3",
        description: "Extra pages",
        quantity: 2,
        unitPriceCents: 1500,
        position: 2,
        lineTotalCents: 3000,
      },
      {
        id: "line-1",
        description: "Brake pads",
        quantity: 1,
        unitPriceCents: 2500,
        position: 0,
        lineTotalCents: 2500,
      },
      {
        id: "line-2",
        description: "Labour",
        quantity: 1.5,
        unitPriceCents: 10000,
        position: 1,
        lineTotalCents: 15000,
      },
      {
        id: "line-free",
        description: "Free check",
        quantity: 1,
        unitPriceCents: 0,
        position: 3,
        lineTotalCents: 0,
      },
    ],
  };

  const initial = quoteFormInitial(quote);
  assert.equal(initial.id, DRAFT_ID);
  assert.equal(initial.updatedAt, DRAFT_UPDATED_AT);
  assert.equal(initial.title, "Brake work");
  assert.deepEqual(initial.person, { id: CONTACT_ID, label: "Quinn Buyer" });
  assert.equal(initial.serviceId, SERVICE_ID);
  assert.equal(initial.validUntil, "2026-12-31");
  assert.equal(initial.note, "Parts arrive on Monday.");
  assert.deepEqual(initial.lines, [
    { description: "Brake pads", quantity: "1", price: "25.00" },
    { description: "Labour", quantity: "1.5", price: "100.00" },
    { description: "Extra pages", quantity: "2", price: "15.00" },
    { description: "Free check", quantity: "1", price: "0.00" },
  ]);

  const formSource = readFileSync(
    "components/client/quotes/QuoteForm.tsx",
    "utf8",
  );
  assert.ok(formSource.includes('initial?.title ?? ""'));
  assert.ok(formSource.includes("initial?.person ?? null"));
  assert.ok(formSource.includes('initial?.serviceId ?? ""'));
  assert.ok(formSource.includes("initial?.validUntil ?? null"));
  assert.ok(formSource.includes('initial?.note ?? ""'));
  assert.ok(formSource.includes("initial.lines.map((line, index)"));
});

test("saving replaces the lines in one go, records one activity row, and leaves the link and status alone", async () => {
  const tokenBefore = store.quotes.get(DRAFT_ID).token;
  const result = await updateQuoteAction(
    DRAFT_ID,
    EDIT_INPUT,
    DRAFT_UPDATED_AT,
  );
  assert.equal(result.error, null, JSON.stringify(result));
  assert.equal(result.id, DRAFT_ID);

  const saved = store.quotes.get(DRAFT_ID);
  assert.equal(saved.title, "Brakes, discs and two more pages");
  assert.equal(saved.contact_id, CONTACT_ID);
  assert.equal(saved.service_id, SERVICE_ID);
  assert.equal(saved.valid_until, "2099-12-31");
  assert.equal(saved.note, "Parts arrive on Monday.");
  assert.equal(saved.status, "draft", "the status is not touched");
  assert.equal(saved.sent_at, null, "the send state is not touched");
  assert.equal(saved.decided_at, null, "the answer state is not touched");
  assert.equal(saved.answer_source, null, "the answer source is not touched");
  assert.equal(saved.token, tokenBefore, "the token is not reused or killed");
  assert.equal(saved.token_used_at, null);

  const savedLines = store.quoteLines.filter(
    (line) => line.quote_id === DRAFT_ID,
  );
  assert.equal(savedLines.length, 3, "old lines are replaced, not added to");
  assert.deepEqual(
    savedLines
      .sort((left, right) => left.position - right.position)
      .map((line) => ({
        description: line.description,
        quantity: line.quantity,
        unitPriceCents: line.unit_price_cents,
        position: line.position,
      })),
    [
      {
        description: "Brake pads",
        quantity: 2,
        unitPriceCents: 2500,
        position: 0,
      },
      {
        description: "Labour",
        quantity: 1.5,
        unitPriceCents: 10000,
        position: 1,
      },
      {
        description: "Extra pages",
        quantity: 2,
        unitPriceCents: 1500,
        position: 2,
      },
    ],
  );
  assert.equal(
    savedLines.some((line) => line.description.startsWith("Old ")),
    false,
    "the old lines are gone",
  );

  const lineWrites = store.writes.filter(
    (write) => write.table === "quote_lines",
  );
  assert.deepEqual(
    lineWrites.map((write) => write.action),
    ["delete", "insert"],
    "all old lines are removed, then all new lines are inserted in one call",
  );
  assert.equal(
    store.writes.filter(
      (write) => write.table === "quotes" && write.action === "update",
    ).length,
    1,
  );

  assert.deepEqual(featureCalls, [["tenant-a", "core_crm", "quotes"]]);
  assert.equal(activityCalls.length, 1);
  assert.equal(activityCalls[0].tenantId, "tenant-a");
  assert.equal(activityCalls[0].action, "quote.updated");
  assert.equal(activityCalls[0].targetType, "quote");
  assert.equal(activityCalls[0].targetLabel, "Q-007");
  assert.deepEqual(activityCalls[0].actor, {
    userId: "user-1",
    name: "Ana Cruz",
  });
  assert.ok(revalidated.includes("/quotes"));
  assert.ok(revalidated.includes(`/quotes/${DRAFT_ID}`));
  assert.ok(revalidated.includes(`/quotes/${DRAFT_ID}/edit`));

  const stale = await updateQuoteAction(
    DRAFT_ID,
    { ...EDIT_INPUT, title: "A second save from the old form" },
    DRAFT_UPDATED_AT,
  );
  assert.equal(stale.error, QUOTE_REFUSED.changed);
  assert.equal(
    activityCalls.length,
    1,
    "a stale save records no second activity row",
  );
});

test("a failed save returns the not-saved line and the form keeps the typed input", async () => {
  const refused = await updateQuoteAction(
    DRAFT_ID,
    { ...EDIT_INPUT, contactId: "20000000-0000-4000-8000-000000000099" },
    DRAFT_UPDATED_AT,
  );
  assert.equal(refused.error, QUOTE_REFUSED.noPerson);
  assert.equal(store.quotes.get(DRAFT_ID).title, "Brake work");
  assert.equal(store.quotes.get(DRAFT_ID).updated_at, DRAFT_UPDATED_AT);
  assert.equal(activityCalls.length, 0);

  failLineInsert = true;
  const failed = await updateQuoteAction(
    DRAFT_ID,
    EDIT_INPUT,
    DRAFT_UPDATED_AT,
  );
  assert.equal(failed.error, NOT_SAVED);
  assert.equal(failed.id, undefined);
  assert.equal(activityCalls.length, 0);

  const formSource = readFileSync(
    "components/client/quotes/QuoteForm.tsx",
    "utf8",
  );
  const start = formSource.indexOf("async function save");
  const end = formSource.indexOf("return (", start);
  assert.ok(start > 0 && end > start);
  const saveBody = formSource.slice(start, end);
  const errorAt = saveBody.indexOf("if (result.error)");
  const successAt = saveBody.indexOf('toast.success("Quote saved as a draft")');
  const pushAt = saveBody.indexOf("router.push");
  assert.ok(errorAt > 0 && successAt > errorAt && pushAt > successAt);
  assert.match(saveBody, /setError\(result\.error\);\s*toast\.error\("Not saved", result\.error\);\s*return;/);
  assert.equal(
    /set(Title|Person|ServiceId|ValidUntil|Note|Lines)\(/.test(saveBody),
    false,
    "the save path never resets a field the owner typed",
  );
});

test("the page button, help steps, activity words and Timeline carry the draft edit rules", () => {
  const page = readFileSync("app/(client)/quotes/[id]/page.tsx", "utf8");
  assert.ok(page.includes('canWrite && data.status === "draft"'));
  assert.ok(page.includes("href={`/quotes/${data.id}/edit`}"));
  assert.ok(page.includes("min-h-11"));
  assert.ok(page.includes("Edit quote"));
  assert.equal(
    page.includes('data.status === "sent"') &&
      page.includes("<EditQuoteButton"),
    false,
    "the edit press is not shown for a sent quote",
  );

  const editPage = readFileSync(
    "app/(client)/quotes/[id]/edit/page.tsx",
    "utf8",
  );
  assert.ok(editPage.includes("<QuoteForm"));
  assert.ok(editPage.includes("quoteFormInitial(quote.data)"));
  assert.ok(editPage.includes('quote.data.status !== "draft"'));
  assert.ok(editPage.includes('title="Edit quote"'));

  const formSource = readFileSync(
    "components/client/quotes/QuoteForm.tsx",
    "utf8",
  );
  assert.ok(formSource.includes('title: "Saving the quote..."'));
  assert.ok(formSource.includes('toast.success("Quote saved as a draft")'));
  assert.ok(
    formSource.includes("updateQuoteAction(initial.id, input, initial.updatedAt)"),
  );
  assert.ok(formSource.includes("router.push(`/quotes/${initial.id}`)"));
  assert.ok(formSource.includes("router.refresh()"));

  const guides = readFileSync("lib/guides-content.ts", "utf8");
  const startArticle = guides.indexOf('slug: "quotes"');
  const endArticle = guides.indexOf('slug: "quotes-page"', startArticle);
  assert.ok(startArticle > 0 && endArticle > startArticle);
  const article = guides.slice(startArticle, endArticle);
  assert.ok(article.includes("To change a saved draft"));
  assert.ok(article.includes("**Edit quote**"));
  assert.ok(article.includes("**Save as draft**"));
  assert.ok(article.includes("shows only on a draft"));
  assert.ok(article.includes("**This quote changed. Reload and try again.**"));
  assert.ok(article.includes('"/quotes/[id]/edit"'));

  const activity = readFileSync("lib/activity.ts", "utf8");
  assert.ok(activity.includes('"quote.updated"'));
  assert.equal(
    activitySentence({
      action: "quote.updated",
      actor: "Ana Cruz",
      targetType: "quote",
      targetLabel: "Q-007",
    }),
    "Ana Cruz updated quote Q-007.",
  );

  const story = readFileSync("lib/contact-story.ts", "utf8");
  assert.ok(story.includes('"quote.updated"'));
  assert.equal(
    contactStoryLines.quoteUpdated("Q-007", "Brake work"),
    "Quote Q-007 updated: Brake work",
  );

  const timeline = readFileSync("lib/db/contact-timeline.ts", "utf8");
  assert.ok(timeline.includes('row.action === "quote.updated"'));
  assert.ok(timeline.includes("contactStoryLines.quoteUpdated"));
});
