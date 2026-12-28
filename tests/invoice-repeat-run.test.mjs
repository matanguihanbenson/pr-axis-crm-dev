import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

mock.module("server-only", () => ({}));

let state;

mock.module("@/app/(client)/invoices/send", () => ({
  sendInvoiceToCustomer: async (_admin, input) => {
    state.sends.push(input);
    return state.sendOutcome ?? { status: "sent", message: "Invoice sent." };
  },
}));

mock.module("@/lib/db/activity", () => ({
  AUTOMATIC_ACTOR: { userId: null, name: "Automatic" },
  recordActivity: async (entry) => {
    state.activity.push(entry);
  },
}));

function runChain(row) {
  const claim = {
    eq: () => claim,
    is: () => claim,
    select: () => ({
      maybeSingle: async () => ({
        data: state.claim === "taken" ? null : (state.claim ?? { id: row.id }),
        error: null,
      }),
    }),
    then: (resolve) => resolve(state.release ?? { data: null, error: null }),
  };
  return claim;
}

function fakeAdmin() {
  return {
    rpc: async (name, args) => {
      state.rpcCalls.push({ name, args });
      return state.rpcOutcome ?? { data: 2, error: null };
    },
    from: (table) => ({
      select: () => {
        const readChain = {
          eq: () => readChain,
          is: () => readChain,
          not: () => readChain,
          order: () => readChain,
          limit: async () => ({ data: state.runs ?? [], error: null }),
        };
        return readChain;
      },
      update: (row) => {
        state.updates.push({ table, row });
        return runChain(state.runs?.[0] ?? { id: "run-1" });
      },
    }),
  };
}

const { runDueInvoiceRepeats } = await import("@/lib/invoice-repeat-run");
const { repeatCadenceWords, repeatModeWords, repeatLastRunWords, INVOICE_REPEAT } = await import(
  "@/lib/invoice-repeats"
);

function run(overrides = {}) {
  state = {
    rpcCalls: [],
    updates: [],
    sends: [],
    activity: [],
    runs: [],
    claim: undefined,
    release: undefined,
    sendOutcome: undefined,
    rpcOutcome: undefined,
    ...overrides,
  };
  return runDueInvoiceRepeats(fakeAdmin(), { from: "crm@example.com", today: "2027-01-01" });
}

function sendRun(overrides = {}) {
  return {
    id: "run-1",
    tenant_id: "tenant-a",
    invoice_id: "inv-9",
    repeat: {
      mode: "send",
      tenant: { id: "tenant-a", business_name: "Ana Co", currency_code: "USD" },
    },
    invoice: { number: "INV-0109" },
    ...overrides,
  };
}

test("a due send-mode repeat makes the copy and sends it through the one send path", async () => {
  const result = await run({ runs: [sendRun()] });
  assert.equal(result.ok, true);
  assert.equal(result.made, 2);
  assert.equal(result.sent, 1);
  assert.equal(state.rpcCalls[0].name, "generate_due_customer_invoice_repeats");
  assert.deepEqual(state.rpcCalls[0].args, { p_today: "2027-01-01" });
  assert.equal(state.sends.length, 1);
  assert.equal(state.sends[0].invoiceId, "inv-9");
  assert.equal(state.sends[0].tenant.id, "tenant-a");
  assert.equal(state.updates[0].row.delivered_at !== undefined, true);
  assert.equal(state.activity.length, 1);
  assert.equal(state.activity[0].action, "invoice.sent");
  assert.equal(state.activity[0].targetLabel, "INV-0109");
});

test("a draft repeat is left alone and no mail goes out", async () => {
  const result = await run({ runs: [sendRun({ repeat: { mode: "draft" } })] });
  assert.equal(result.ok, true);
  assert.equal(result.sent, 0);
  assert.equal(state.sends.length, 0);
  assert.equal(state.updates.length, 0);
  assert.equal(state.activity.length, 0);
});

test("a failed send frees the run again so the next run can try", async () => {
  const result = await run({
    runs: [sendRun()],
    sendOutcome: { status: "failed", message: "The mail provider did not take the message." },
  });
  assert.equal(result.failed, 1);
  assert.equal(result.sent, 0);
  const release = state.updates.find((entry) => entry.row.delivered_at === null);
  assert.ok(release);
  assert.equal(release.row.delivery_error, "The mail provider did not take the message.");
  assert.equal(state.activity.length, 0);
});

test("a run already claimed by another worker is skipped, not sent twice", async () => {
  const result = await run({ runs: [sendRun()], claim: "taken" });
  assert.equal(result.skipped, 1);
  assert.equal(result.sent, 0);
  assert.equal(state.sends.length, 0);
});

test("a repeat with no tenant or no invoice is skipped", async () => {
  const result = await run({ runs: [sendRun({ invoice_id: null })] });
  assert.equal(result.skipped, 1);
  assert.equal(state.sends.length, 0);
});

test("a database refusal is reported plainly", async () => {
  const result = await run({ rpcOutcome: { data: null, error: { message: "CRM_DATA_FAILED" } } });
  assert.equal(result.ok, false);
  assert.equal(result.error, "CRM_DATA_FAILED");
});

test("the list words name the cadence and what each copy becomes", () => {
  assert.equal(repeatCadenceWords("monthly"), "Every month");
  assert.equal(repeatCadenceWords("weeks", 2), "Every 2 weeks");
  assert.equal(repeatCadenceWords("weeks", 3), "Every 3 weeks");
  assert.equal(repeatCadenceWords("quarterly"), "Every 3 months");
  assert.equal(repeatModeWords("draft"), "a draft each time");
  assert.equal(repeatModeWords("send"), "sent on the day");
  assert.equal(INVOICE_REPEAT.on, "On");
  assert.equal(INVOICE_REPEAT.next, "Next copy");
});

test("the last copy line says made or sent today, and a failed send says not sent", () => {
  const draft = { periodDate: "2027-01-01", deliveredAt: null, deliveryError: null, mode: "draft" };
  const sent = {
    periodDate: "2027-01-01",
    deliveredAt: "2027-01-01T09:00:00.000Z",
    deliveryError: null,
    mode: "send",
  };
  const failed = {
    periodDate: "2027-01-01",
    deliveredAt: null,
    deliveryError: "The mail provider did not take the message.",
    mode: "send",
  };
  assert.equal(repeatLastRunWords(draft, "2027-01-01"), "Made today");
  assert.equal(repeatLastRunWords(sent, "2027-01-01"), "Sent today");
  assert.equal(repeatLastRunWords(failed, "2027-01-01"), "Not sent");
  assert.equal(repeatLastRunWords(draft, "2027-01-02"), "Made on Jan 1, 2027");
  assert.equal(repeatLastRunWords(sent, "2027-01-02"), "Sent on Jan 1, 2027");
  assert.equal(INVOICE_REPEAT.lastCopy, "Last copy");
});

test("the invoice cron runs the repeat step after its own work, guarded and in its own try", () => {
  const route = readFileSync("app/api/cron/invoice-reminders/route.ts", "utf8");
  assert.equal(route.includes("runDueInvoiceRepeats"), true);
  assert.equal(route.includes("guardRequest"), true);
  assert.match(route, /try \{\s*const run = await runDueInvoiceRepeats/);
  assert.match(route, /catch \(cause\) \{/);
  // One RPC now lives in the runner, not twice in the route.
  assert.equal(route.includes('admin.rpc("generate_due_customer_invoice_repeats"'), false);
  assert.equal(
    route.lastIndexOf("runDueInvoiceRepeats") > route.lastIndexOf("processQueuedInvoiceReminders"),
    true,
  );
});

test("the Repeat page reads only the runs of the rows it shows", () => {
  const page = readFileSync("app/(client)/invoices/repeats/page.tsx", "utf8");
  assert.equal(page.includes("listRepeatLastRuns"), true);
  assert.equal(page.includes("repeats.data.map((repeat) => repeat.id)"), true);
  assert.equal(page.includes("todayIn"), true);

  const list = readFileSync("components/client/invoices/RepeatSchedules.tsx", "utf8");
  assert.equal(list.includes("repeatLastRunWords"), true);
  assert.equal(list.includes("INVOICE_REPEAT.lastCopy"), true);
  assert.equal(list.includes("lastRun?.deliveryError"), true);
});

test("the migration adds the mode and the delivery record to the repeat tables", () => {
  const sql = readFileSync("supabase/migrations/20261228160000_invoice_repeat_send_mode.sql", "utf8");
  assert.match(sql, /add column if not exists mode text not null default 'draft'/);
  assert.match(sql, /customer_invoice_repeats_mode_check/);
  assert.match(sql, /add column if not exists delivered_at timestamptz/);
  assert.match(sql, /add column if not exists delivery_error text/);
  assert.match(sql, /p_mode text default 'draft'/);
  assert.match(sql, /create index if not exists customer_invoice_repeat_runs_pending_idx/);
  // The repeat already has one table and one set of copy rules.
  assert.equal(sql.includes("create table"), false);
});

test("the repeat press, the list and the page use the one existing repeat store", () => {
  const modal = readFileSync("components/client/invoices/InvoiceRepeats.tsx", "utf8");
  assert.equal(modal.includes("INVOICE_REPEAT_MODE_OPTIONS"), true);
  assert.equal(modal.includes("INVOICE_REPEAT_EVERY_TWO_WEEKS"), true);
  assert.equal(modal.includes("mode,"), true);

  const page = readFileSync("app/(client)/invoices/repeats/page.tsx", "utf8");
  assert.equal(page.includes("listCustomerInvoiceRepeats"), true);
  assert.equal(page.includes("RepeatSchedules"), true);

  const list = readFileSync("components/client/invoices/RepeatSchedules.tsx", "utf8");
  assert.equal(list.includes("OptimisticSwitch"), true);
  assert.equal(list.includes("setInvoiceRepeatStateAction"), true);
  assert.equal(list.includes("/contacts/"), true);

  const invoices = readFileSync("app/(client)/invoices/page.tsx", "utf8");
  assert.equal(invoices.includes('href="/invoices/repeats"'), true);

  const actions = readFileSync("app/(client)/invoices/actions.ts", "utf8");
  assert.equal(actions.includes("isInvoiceRepeatMode"), true);
});
