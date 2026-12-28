import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

mock.module("server-only", () => ({}));

const { tenantDataExportChunks } = await import("@/lib/db/tenant-data-export");
const {
  DATA_EXPORT_ARRAY_NAMES,
  DATA_EXPORT_COPY,
  SECRET_REDACTION,
  dataExportFilename,
  scrubSecrets,
} = await import("@/lib/data-export");
const { TOAST_COPY } = await import("@/lib/toast");

const NOW = new Date("2026-12-21T12:34:56.000Z");
const TENANT_A = "tenant-a";
const TENANT_B = "tenant-b";

const FAKE_STRIPE = "sk_live_" + "SECRETVALUE123456";
const FAKE_STRIPE_2 = "sk_live_" + "ABCDEFGH12345678";
const FAKE_RESEND = "re_" + "SECRETRESEND123456789012";

const SECRET_VALUES = [
  FAKE_STRIPE,
  FAKE_STRIPE_2,
  FAKE_RESEND,
  "q_secret_token_value",
  "inv_secret_token_value",
  "manage_secret_token_value",
  "preview_secret_token_value",
  "review_secret_token_value",
  "booking_secret_token_value",
  "provider_account_secret_value",
  "tenant-a/c1/file-secret.pdf",
  "https://signed.example.com/file-secret",
  "webhook_secret_value",
];

const DATASET = {
  team_people: [
    {
      user_id: "u1",
      full_name: "Ana Owner",
      email: "ana@example.com",
      role: "client_admin",
      joined_at: "2026-01-02T03:04:05.000Z",
    },
    {
      user_id: "u2",
      full_name: "",
      email: "ben@example.com",
      role: "client_user",
      joined_at: "2026-03-04T05:06:07.000Z",
    },
  ],
  tenants: [
    {
      id: TENANT_A,
      slug: "northline-plumbing",
      business_name: "Northline Plumbing",
      timezone: "America/Chicago",
      currency_code: "USD",
      plan: "crm_system",
      plan_period_end: "2027-01-01T00:00:00.000Z",
      scheduled_plan: null,
      scheduled_plan_at: null,
      status: "active",
      theme: "charcoal",
      mode: "dark",
      work_word: "visit",
      brand_color: "#60a5fa",
      business_hours: { mon: { open: "09:00", close: "17:00" } },
      contact_name: "Ana Owner",
      contact_email: "ana@example.com",
      contact_phone: "+15550001111",
      notify_email: "alerts@example.com",
      notify_phone: "+15550002222",
      email_sender_name: "Northline",
      email_reply_to: "reply@example.com",
      email_signature: "Northline Plumbing",
      booking_link: "https://example.com/book/northline",
      review_link: "https://example.com/review/northline",
      booking_link_active: true,
      business_address: "1 Main St",
      business_phone: "+15550003333",
      phone_number: "+15550004444",
      message_name: "Northline",
      booking_slot_minutes: 30,
      booking_max_per_hour: 1,
      booking_max_per_day: 4,
      booking_window_start: "09:00:00",
      booking_window_end: "17:00:00",
      booking_meeting_methods: ["phone"],
      booking_intro: "Welcome",
      booking_availability: null,
      booking_buffer_minutes: 0,
      booking_min_notice_minutes: 30,
      booking_days_off: [],
      services: [],
      logo_url: null,
      payment_instructions: null,
      review_mode: "ours",
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-12-01T00:00:00.000Z",
      preview_token: "preview_secret_token_value",
      review_token: "review_secret_token_value",
      booking_token: "booking_secret_token_value",
      provider_account_id: "provider_account_secret_value",
    },
    {
      id: TENANT_B,
      slug: "other-business",
      business_name: "Other Business Roofing",
      timezone: "UTC",
      currency_code: "USD",
      plan: "starter",
      status: "active",
      business_hours: null,
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    },
  ],
  tenant_modules: [
    { id: "tm1", tenant_id: TENANT_A, module_id: "core_crm", enabled: true, enabled_at: "2026-01-01T00:00:00.000Z", config: { api_key: FAKE_STRIPE, webhook_secret_value: "webhook_secret_value" } },
    { id: "tm2", tenant_id: TENANT_A, module_id: "booking_page", enabled: false, enabled_at: null, config: {} },
    { id: "tm3", tenant_id: TENANT_B, module_id: "core_crm", enabled: true, enabled_at: "2026-01-01T00:00:00.000Z", config: {} },
  ],
  tenant_module_features: [
    { tenant_id: TENANT_A, module_id: "core_crm", feature_id: "contacts", enabled: true },
    { tenant_id: TENANT_B, module_id: "core_crm", feature_id: "contacts", enabled: true },
  ],
  contacts: [
    {
      id: "c1", tenant_id: TENANT_A, company_id: "co1", name: "Maria Santos", phone: "+15551110001", email: "maria@example.com",
      source: "manual", lifecycle: "won", won_at: "2026-02-01T00:00:00.000Z", lost_at: null, lost_reason: null,
      later_until: null, tags: ["vip"], custom_fields: { api_key: FAKE_STRIPE_2, favorite: "tea", note: "Bearer abcdefghijklmnopqrstuvwxyz123456" },
      last_activity_at: "2026-12-20T00:00:00.000Z", replied: true, booked: true, no_show: false, job_done: true,
      review_left: false, review_link_sent_at: null, notes: "Regular customer", created_at: "2026-02-01T00:00:00.000Z",
      updated_at: "2026-12-20T00:00:00.000Z", deleted_at: null, archived_at: null,
    },
    { id: "c2", tenant_id: TENANT_A, company_id: null, name: "Open Lead", phone: null, email: null, source: "form", lifecycle: "lead", won_at: null, lost_at: null, lost_reason: null, later_until: null, tags: [], custom_fields: {}, last_activity_at: null, replied: false, booked: false, no_show: false, job_done: false, review_left: false, review_link_sent_at: null, notes: null, created_at: "2026-12-01T00:00:00.000Z", updated_at: "2026-12-01T00:00:00.000Z", deleted_at: null, archived_at: null },
    { id: "c3", tenant_id: TENANT_A, company_id: null, name: "Later Lead", phone: null, email: null, source: "form", lifecycle: "later", won_at: null, lost_at: null, lost_reason: null, later_until: "2027-01-05", tags: [], custom_fields: {}, last_activity_at: null, replied: false, booked: false, no_show: false, job_done: false, review_left: false, review_link_sent_at: null, notes: null, created_at: "2026-12-02T00:00:00.000Z", updated_at: "2026-12-02T00:00:00.000Z", deleted_at: null, archived_at: null },
    { id: "c4", tenant_id: TENANT_A, company_id: null, name: "Lost Lead", phone: null, email: null, source: "form", lifecycle: "lost", won_at: null, lost_at: "2026-12-03T00:00:00.000Z", lost_reason: "Price", later_until: null, tags: [], custom_fields: {}, last_activity_at: null, replied: false, booked: false, no_show: false, job_done: false, review_left: false, review_link_sent_at: null, notes: null, created_at: "2026-12-03T00:00:00.000Z", updated_at: "2026-12-03T00:00:00.000Z", deleted_at: null, archived_at: null },
    { id: "c5", tenant_id: TENANT_B, company_id: null, name: "Other Business Lead", phone: null, email: null, source: "form", lifecycle: "lead", won_at: null, lost_at: null, lost_reason: null, later_until: null, tags: [], custom_fields: {}, last_activity_at: null, replied: false, booked: false, no_show: false, job_done: false, review_left: false, review_link_sent_at: null, notes: null, created_at: "2026-12-04T00:00:00.000Z", updated_at: "2026-12-04T00:00:00.000Z", deleted_at: null, archived_at: null },
    { id: "c6", tenant_id: TENANT_A, company_id: null, name: "Extra Person", phone: null, email: null, source: "manual", lifecycle: "won", won_at: "2026-04-01T00:00:00.000Z", lost_at: null, lost_reason: null, later_until: null, tags: [], custom_fields: {}, last_activity_at: null, replied: false, booked: false, no_show: false, job_done: false, review_left: false, review_link_sent_at: null, notes: null, created_at: "2026-04-01T00:00:00.000Z", updated_at: "2026-04-01T00:00:00.000Z", deleted_at: null, archived_at: null },
  ],
  companies: [
    { id: "co1", tenant_id: TENANT_A, name: "Santos Cafe", phone: null, email: null, website: null, notes: null, archived_at: null, created_at: "2026-02-01T00:00:00.000Z", updated_at: "2026-02-01T00:00:00.000Z" },
    { id: "co2", tenant_id: TENANT_B, name: "Other Business Co", phone: null, email: null, website: null, notes: null, archived_at: null, created_at: "2026-02-01T00:00:00.000Z", updated_at: "2026-02-01T00:00:00.000Z" },
  ],
  opportunities: [
    {
      id: "d1", tenant_id: TENANT_A, pipeline_id: "p1", stage_id: "s1", contact_id: "c2", title: "Bathroom refit",
      value_amount: 1250.5, value_currency_code: "USD", value_original_amount: 1250.5, value_original_currency: "USD",
      value_exchange_rate: 1, value_rate_source: "manual", value_converted_at: null, tags: [], expected_close_date: "2027-01-10",
      notes: null, next_action: "Call back", action_due: "2026-12-22", action_owner: "u1", last_follow_up_outcome: null,
      position: 0, closed_at: null, deleted_at: null, created_at: "2026-12-01T00:00:00.000Z", updated_at: "2026-12-01T00:00:00.000Z",
    },
    { id: "d2", tenant_id: TENANT_B, pipeline_id: "p2", stage_id: "s2", contact_id: "c5", title: "Other Business Deal", value_amount: 99, value_currency_code: "USD", tags: [], next_action: "Other", position: 0, created_at: "2026-12-01T00:00:00.000Z", updated_at: "2026-12-01T00:00:00.000Z" },
  ],
  quotes: [
    {
      id: "q1", tenant_id: TENANT_A, contact_id: "c1", service_id: "sv1", number: "Q-001", title: "Water heater",
      status: "accepted", valid_until: "2026-12-31", note: "Includes parts", sent_at: "2026-12-10T00:00:00.000Z",
      decided_at: "2026-12-11T00:00:00.000Z", answer_source: "customer", created_at: "2026-12-09T00:00:00.000Z",
      updated_at: "2026-12-11T00:00:00.000Z", token: "q_secret_token_value", token_used_at: "2026-12-11T00:00:00.000Z",
    },
    { id: "q2", tenant_id: TENANT_B, contact_id: "c5", number: "Q-900", title: "Other Business Quote", status: "draft", created_at: "2026-12-09T00:00:00.000Z", updated_at: "2026-12-09T00:00:00.000Z" },
  ],
  quote_lines: [
    { id: "ql2", quote_id: "q1", description: "Labour", quantity: 2, unit_price_cents: 5000, position: 1, created_at: "2026-12-09T00:00:00.000Z" },
    { id: "ql1", quote_id: "q1", description: "Heater", quantity: 1, unit_price_cents: 25000, position: 0, created_at: "2026-12-09T00:00:00.000Z" },
    { id: "ql3", quote_id: "q2", description: "Other business line", quantity: 1, unit_price_cents: 9999, position: 0, created_at: "2026-12-09T00:00:00.000Z" },
  ],
  customer_invoices: [
    {
      id: "inv1", tenant_id: TENANT_A, number: "INV-0001", company_id: "co1", contact_id: "c1", quote_id: "q1",
      issue_date: "2026-12-12", due_date: "2026-12-26", currency: "USD", note: null, state: "sent", total_cents: 35000,
      paid_by_payments: false, sent_at: "2026-12-12T00:00:00.000Z", paid_at: null, voided_at: null,
      created_at: "2026-12-12T00:00:00.000Z", updated_at: "2026-12-12T00:00:00.000Z", token: "inv_secret_token_value",
    },
    { id: "inv2", tenant_id: TENANT_B, number: "INV-9000", currency: "EUR", state: "sent", total_cents: 100, created_at: "2026-12-12T00:00:00.000Z", updated_at: "2026-12-12T00:00:00.000Z" },
  ],
  customer_invoice_lines: [
    { id: "il1", tenant_id: TENANT_A, invoice_id: "inv1", description: "Heater", quantity: 1, unit_price_cents: 25000, amount_cents: 25000, position: 0, created_at: "2026-12-12T00:00:00.000Z" },
    { id: "il2", tenant_id: TENANT_B, invoice_id: "inv2", description: "Other line", quantity: 1, unit_price_cents: 100, amount_cents: 100, position: 0, created_at: "2026-12-12T00:00:00.000Z" },
  ],
  customer_invoice_payments: [
    { id: "pay1", tenant_id: TENANT_A, invoice_id: "inv1", amount_cents: 10000, paid_on: "2026-12-15", method: "cash", note: null, recorded_by: "u1", created_at: "2026-12-15T00:00:00.000Z" },
    { id: "pay2", tenant_id: TENANT_B, invoice_id: "inv2", amount_cents: 50, paid_on: "2026-12-15", method: "cash", note: null, recorded_by: "u1", created_at: "2026-12-15T00:00:00.000Z" },
  ],
  appointments: [
    { id: "v1", tenant_id: TENANT_A, contact_id: "c1", title: "Fix sink", starts_at: "2026-12-22T15:00:00.000Z", ends_at: "2026-12-22T16:00:00.000Z", booking_date: null, meeting_method: { type: "phone" }, service_id: "sv1", staff_user_id: "u2", staff_name: "Ben Staff", status: "booked", is_test: false, notes: "Ring bell", price_cents: 5000, deleted_at: null, created_at: "2026-12-20T00:00:00.000Z", updated_at: "2026-12-20T00:00:00.000Z", manage_token: "manage_secret_token_value" },
    { id: "v2", tenant_id: TENANT_B, contact_id: "c5", title: "Other Business Visit", starts_at: "2026-12-22T15:00:00.000Z", ends_at: "2026-12-22T16:00:00.000Z", status: "booked", created_at: "2026-12-20T00:00:00.000Z", updated_at: "2026-12-20T00:00:00.000Z" },
  ],
  tasks: [
    { id: "t1", tenant_id: TENANT_A, title: "Order part", note: null, due_date: "2026-12-22", owner: "u1", status: "open", done_at: null, contact_id: "c1", company_id: "co1", opportunity_id: null, project_id: null, created_at: "2026-12-20T00:00:00.000Z", updated_at: "2026-12-20T00:00:00.000Z" },
    { id: "t2", tenant_id: TENANT_B, title: "Other Business Task", due_date: "2026-12-22", status: "open", created_at: "2026-12-20T00:00:00.000Z", updated_at: "2026-12-20T00:00:00.000Z" },
  ],
  projects: [
    { id: "pr1", tenant_id: TENANT_A, name: "Kitchen", company_id: "co1", contact_id: "c1", value_cents: 500000, start_date: "2027-01-01", due_date: "2027-02-01", stage: "plan", notes: null, created_at: "2026-12-20T00:00:00.000Z", updated_at: "2026-12-20T00:00:00.000Z" },
    { id: "pr2", tenant_id: TENANT_B, name: "Other Business Project", value_cents: 10, stage: "plan", created_at: "2026-12-20T00:00:00.000Z", updated_at: "2026-12-20T00:00:00.000Z" },
  ],
  services: [
    { id: "sv1", tenant_id: TENANT_A, name: "Plumbing Visit", price_cents: 5000, length_minutes: 60, description: null, is_active: true, created_at: "2026-12-01T00:00:00.000Z", updated_at: "2026-12-01T00:00:00.000Z" },
    { id: "sv2", tenant_id: TENANT_B, name: "Other Business Service", price_cents: 100, length_minutes: 30, is_active: true, created_at: "2026-12-01T00:00:00.000Z", updated_at: "2026-12-01T00:00:00.000Z" },
  ],
  email_templates: [
    { id: "tpl1", tenant_id: TENANT_A, name: "Welcome", kind: "general", subject: "Hello", blocks: [{ type: "text", text: "Hi" }], accent_color: "#60a5fa", font: "sans", created_at: "2026-12-01T00:00:00.000Z", updated_at: "2026-12-01T00:00:00.000Z" },
    { id: "tpl2", tenant_id: TENANT_B, name: "Other Business Template", kind: "general", subject: "Hi", blocks: [], accent_color: "#60a5fa", font: "sans", created_at: "2026-12-01T00:00:00.000Z", updated_at: "2026-12-01T00:00:00.000Z" },
  ],
  custom_field_defs: [
    { id: "cf1", tenant_id: TENANT_A, record_type: "person", label: "Gate code", type: "text", choices: [], is_required: false, position: 0, retired_at: null, created_by: "u1", created_at: "2026-12-01T00:00:00.000Z", updated_at: "2026-12-01T00:00:00.000Z" },
    { id: "cf2", tenant_id: TENANT_B, record_type: "person", label: "Other Business Field", type: "text", choices: [], is_required: false, position: 0, created_at: "2026-12-01T00:00:00.000Z", updated_at: "2026-12-01T00:00:00.000Z" },
  ],
  custom_field_values: [
    { id: "cfv1", tenant_id: TENANT_A, field_id: "cf1", record_id: "c1", value_text: "1234", created_at: "2026-12-01T00:00:00.000Z", updated_at: "2026-12-01T00:00:00.000Z" },
    { id: "cfv2", tenant_id: TENANT_A, field_id: "cf1", record_id: "c2", value_text: FAKE_STRIPE, created_at: "2026-12-01T00:00:00.000Z", updated_at: "2026-12-01T00:00:00.000Z" },
    { id: "cfv3", tenant_id: TENANT_B, field_id: "cf2", record_id: "c5", value_text: "other", created_at: "2026-12-01T00:00:00.000Z", updated_at: "2026-12-01T00:00:00.000Z" },
  ],
  automations: [
    {
      id: "a1", tenant_id: TENANT_A, name: "Welcome flow", active: true, trigger_type: "new_lead", trigger_stage_id: null,
      delay_minutes: 0, trigger_hours_before: 24,
      steps: [
        { action: "send_email", templateId: "tpl1", api_key: FAKE_STRIPE },
        { action: "add_note", text: "Say hello" },
      ],
      created_at: "2026-12-01T00:00:00.000Z", updated_at: "2026-12-01T00:00:00.000Z",
    },
    { id: "a2", tenant_id: TENANT_B, name: "Other Business Automation", active: false, trigger_type: "new_lead", delay_minutes: 0, steps: [], created_at: "2026-12-01T00:00:00.000Z", updated_at: "2026-12-01T00:00:00.000Z" },
  ],
  module_entitlements: [
    { id: "me1", tenant_id: TENANT_A, module_code: "automations", billing: "once", amount_cents: 4900, currency: "USD", paid_at: "2026-11-01T00:00:00.000Z", created_at: "2026-11-01T00:00:00.000Z" },
    { id: "me2", tenant_id: TENANT_B, module_code: "automations", billing: "once", amount_cents: 4900, currency: "USD", paid_at: "2026-11-01T00:00:00.000Z", created_at: "2026-11-01T00:00:00.000Z" },
  ],
  record_files: [
    { id: "f1", tenant_id: TENANT_A, contact_id: "c1", company_id: null, name: "contract.pdf", size_bytes: 2048, mime_type: "application/pdf", added_by: "u1", created_at: "2026-12-18T00:00:00.000Z", storage_path: "tenant-a/c1/file-secret.pdf", download_url: "https://signed.example.com/file-secret" },
    { id: "f2", tenant_id: TENANT_B, contact_id: "c5", company_id: null, name: "other.pdf", size_bytes: 10, mime_type: "application/pdf", added_by: "u1", created_at: "2026-12-18T00:00:00.000Z", storage_path: "tenant-b/c5/other.pdf" },
  ],
};

function pathValue(row, column) {
  return row == null ? undefined : row[column];
}

/** A small fake of the Supabase query builder with paging, filters and RPC. */
function fakeClient(dataset = DATASET) {
  const queries = [];

  function builder(table) {
    const call = {
      table,
      select: "",
      filters: [],
      orders: [],
      range: null,
      mode: "many",
    };
    queries.push(call);

    function resolve(call) {
      if (dataset.errors && dataset.errors[call.table]) {
        return { data: null, error: { message: dataset.errors[call.table] } };
      }
      let rows = [...(dataset[call.table] ?? [])];
      for (const [kind, column, ...rest] of call.filters) {
        if (kind === "eq") {
          rows = rows.filter((row) => pathValue(row, column) === rest[0]);
        } else if (kind === "in") {
          rows = rows.filter((row) => rest[0].includes(pathValue(row, column)));
        }
      }
      for (const [column, options] of [...call.orders].reverse()) {
        rows = rows.toSorted((left, right) => {
          const gap = String(pathValue(left, column) ?? "").localeCompare(
            String(pathValue(right, column) ?? ""),
          );
          return options?.ascending === false ? -gap : gap;
        });
      }
      if (call.range) {
        const [from, to] = call.range;
        rows = rows.slice(from, to + 1);
      }
      return { data: rows, error: null };
    }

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
      order(column, options) {
        call.orders.push([column, options]);
        return chain;
      },
      range(from, to) {
        call.range = [from, to];
        return chain;
      },
      maybeSingle() {
        call.mode = "maybeSingle";
        const result = resolve(call);
        return Promise.resolve({
          data: Array.isArray(result.data) ? (result.data[0] ?? null) : null,
          error: result.error,
        });
      },
      then(resolvePromise, rejectPromise) {
        return Promise.resolve(resolve(call)).then(resolvePromise, rejectPromise);
      },
    };
    return chain;
  }

  return {
    queries,
    client: {
      from: builder,
      async rpc(name, args) {
        queries.push({ table: `rpc:${name}`, args: args ?? null });
        if (dataset.rpcError) return { data: null, error: { message: "rpc failed" } };
        if (name === "team_list_people") {
          return { data: dataset.team_people ?? [], error: null };
        }
        return { data: null, error: null };
      },
    },
  };
}

async function readExport(options = {}, dataset = DATASET, tenantId = TENANT_A) {
  const fake = fakeClient(dataset);
  let raw = "";
  let failure = null;
  try {
    for await (const chunk of tenantDataExportChunks(fake.client, tenantId, {
      now: NOW,
      pageSize: 2,
      ...options,
    })) {
      raw += chunk;
    }
  } catch (error) {
    failure = error;
  }
  return { raw, failure, queries: fake.queries, parsed: failure ? null : JSON.parse(raw) };
}

test("the file name is pr-axis-<business-slug>-<YYYY-MM-DD>.json", () => {
  assert.equal(
    dataExportFilename("northline-plumbing", "2026-12-21"),
    "pr-axis-northline-plumbing-2026-12-21.json",
  );
  assert.equal(
    dataExportFilename("acme", "2027-01-01"),
    "pr-axis-acme-2027-01-01.json",
  );
});

test("the document has exported_at, business, then one plainly named array per kind", async () => {
  const { failure, parsed } = await readExport();
  assert.equal(failure, null, String(failure));

  assert.deepEqual(Object.keys(parsed), [
    "exported_at",
    "business",
    ...DATA_EXPORT_ARRAY_NAMES,
  ]);
  assert.deepEqual([...DATA_EXPORT_ARRAY_NAMES], [
    "team",
    "contacts",
    "companies",
    "deals",
    "leads",
    "quotes",
    "invoices",
    "payments",
    "visits",
    "tasks",
    "projects",
    "time_entries",
    "expenses",
    "services",
    "templates",
    "custom_field_defs",
    "custom_field_values",
    "automations",
    "modules_bought",
    "files",
  ]);
  assert.equal(parsed.exported_at, NOW.toISOString());
  for (const key of DATA_EXPORT_ARRAY_NAMES) {
    assert.equal(Array.isArray(parsed[key]), true, `${key} is an array`);
  }
});

test("the business, records, lines, money and dates come out whole", async () => {
  const { failure, parsed } = await readExport();
  assert.equal(failure, null, String(failure));

  assert.equal(parsed.business.business_name, "Northline Plumbing");
  assert.equal(parsed.business.timezone, "America/Chicago");
  assert.equal(parsed.business.currency_code, "USD");
  assert.equal(parsed.business.plan, "crm_system");
  assert.deepEqual(parsed.business.business_hours, {
    mon: { open: "09:00", close: "17:00" },
  });
  assert.deepEqual(parsed.business.modules, [
    { module_id: "booking_page", enabled: false, enabled_at: null },
    { module_id: "core_crm", enabled: true, enabled_at: "2026-01-01T00:00:00.000Z" },
  ]);
  assert.deepEqual(parsed.business.features, [
    { module_id: "core_crm", feature_id: "contacts", enabled: true },
  ]);

  assert.deepEqual(
    parsed.team.map((person) => [person.name, person.email, person.role, person.joined_at]),
    [
      ["Ana Owner", "ana@example.com", "client_admin", "2026-01-02T03:04:05.000Z"],
      ["ben@example.com", "ben@example.com", "client_user", "2026-03-04T05:06:07.000Z"],
    ],
  );
  assert.deepEqual(Object.keys(parsed.team[0]).toSorted(), [
    "email",
    "joined_at",
    "name",
    "role",
  ]);

  assert.equal(parsed.contacts.length, 5);
  assert.equal(parsed.contacts[0].name, "Maria Santos");
  assert.equal(parsed.contacts[0].created_at, "2026-02-01T00:00:00.000Z");
  assert.deepEqual(
    parsed.leads.map((lead) => lead.name),
    ["Open Lead", "Later Lead"],
    "leads holds the open and later leads only",
  );

  assert.equal(parsed.companies.length, 1);
  assert.equal(parsed.deals[0].title, "Bathroom refit");
  assert.equal(parsed.deals[0].value_amount, 1250.5);
  assert.equal(parsed.deals[0].value_currency_code, "USD");

  assert.equal(parsed.quotes.length, 1);
  assert.equal(parsed.quotes[0].number, "Q-001");
  assert.equal(parsed.quotes[0].currency, "USD");
  assert.deepEqual(
    parsed.quotes[0].lines.map((line) => [line.description, line.unit_price_cents, line.currency]),
    [
      ["Heater", 25000, "USD"],
      ["Labour", 5000, "USD"],
    ],
  );

  assert.equal(parsed.invoices.length, 1);
  assert.equal(parsed.invoices[0].number, "INV-0001");
  assert.equal(parsed.invoices[0].total_cents, 35000);
  assert.equal(parsed.invoices[0].currency, "USD");
  assert.deepEqual(
    parsed.invoices[0].lines.map((line) => [line.description, line.amount_cents, line.currency]),
    [["Heater", 25000, "USD"]],
  );

  assert.equal(parsed.payments.length, 1);
  assert.equal(parsed.payments[0].amount_cents, 10000);
  assert.equal(parsed.payments[0].currency, "USD");
  assert.equal(parsed.payments[0].invoice_number, "INV-0001");

  assert.equal(parsed.visits[0].title, "Fix sink");
  assert.equal(parsed.visits[0].price_cents, 5000);
  assert.equal(parsed.visits[0].currency, "USD");
  assert.equal(parsed.tasks[0].title, "Order part");
  assert.equal(parsed.projects[0].value_cents, 500000);
  assert.equal(parsed.projects[0].currency, "USD");
  assert.equal(parsed.services[0].price_cents, 5000);
  assert.equal(parsed.services[0].currency, "USD");
  assert.equal(parsed.templates[0].name, "Welcome");
  assert.equal(parsed.custom_field_defs[0].label, "Gate code");
  assert.equal(parsed.custom_field_values.length, 2);
  assert.equal(parsed.custom_field_values[0].value_text, "1234");

  assert.equal(parsed.automations[0].name, "Welcome flow");
  assert.equal(parsed.automations[0].active, true);
  assert.equal(parsed.automations[0].trigger_type, "new_lead");
  assert.deepEqual(parsed.automations[0].steps, [
    { action: "send_email", template_id: "tpl1" },
    { action: "add_note", text: "Say hello" },
  ]);

  assert.equal(parsed.modules_bought[0].module_code, "automations");
  assert.equal(parsed.modules_bought[0].amount_cents, 4900);
  assert.equal(parsed.modules_bought[0].currency, "USD");

  assert.equal(parsed.files.length, 1);
  assert.equal(parsed.files[0].name, "contract.pdf");
  assert.equal(parsed.files[0].size_bytes, 2048);
  assert.equal(parsed.files[0].mime_type, "application/pdf");
  assert.equal(parsed.files[0].uploader_name, "Ana Owner");
  assert.equal(parsed.files[0].created_at, "2026-12-18T00:00:00.000Z");
});

test("nothing from another business enters the file, and every read is held to the session tenant", async () => {
  const { failure, raw, parsed, queries } = await readExport();
  assert.equal(failure, null, String(failure));

  for (const forbidden of [
    "Other Business",
    "other-business",
    "tenant-b",
    "Other Business Co",
    "Other Business Deal",
    "Other Business Quote",
    "Other Business Visit",
    "Other Business Task",
    "Other Business Project",
    "Other Business Service",
    "Other Business Template",
    "Other Business Field",
    "Other Business Automation",
    "Other line",
    "Other business line",
  ]) {
    assert.equal(raw.includes(forbidden), false, `${forbidden} stays out`);
  }

  assert.equal(queries.some((call) => call.table === "rpc:team_list_people"), true);

  for (const call of queries) {
    if (call.table.startsWith("rpc:")) continue;
    if (call.table === "quote_lines") {
      const filter = call.filters.find(([kind, column]) => kind === "in" && column === "quote_id");
      assert.ok(filter, "quote_lines are read only for this tenant's quote page");
      assert.deepEqual(filter[2], ["q1"]);
      continue;
    }
    if (call.table === "tenants") {
      assert.deepEqual(call.filters, [["eq", "id", TENANT_A]]);
      continue;
    }
    const held = call.filters.some(
      ([kind, column, value]) => kind === "eq" && column === "tenant_id" && value === TENANT_A,
    );
    assert.ok(held, `${call.table} read must hold to the session tenant`);
  }

  // No per-row reads: contacts are read in pages of two, not once per person.
  const contactCalls = queries.filter((call) => call.table === "contacts");
  assert.equal(contactCalls.length > 0, true);
  assert.deepEqual(
    contactCalls.slice(0, 3).map((call) => call.range),
    [
      [0, 1],
      [2, 3],
      [4, 5],
    ],
  );
  assert.equal(
    queries.some(
      (call) =>
        !call.table.startsWith("rpc:") &&
        call.table !== "tenants" &&
        call.filters.some(([kind, column]) => kind === "eq" && column === "id"),
    ),
    false,
    "no record is read one row at a time",
  );
  assert.equal(
    queries.every((call) => call.range == null || call.range[1] - call.range[0] + 1 <= 2),
    true,
  );
  assert.equal(parsed.contacts.length, 5);
});

test("a secret-shaped key or value never enters the output", async () => {
  const { failure, raw, parsed } = await readExport();
  assert.equal(failure, null, String(failure));

  for (const secret of SECRET_VALUES) {
    assert.equal(raw.includes(secret), false, `${secret} must not enter the file`);
  }
  assert.equal(raw.includes("sk_live_"), false);
  assert.equal(raw.includes("Bearer "), false);

  assert.equal(parsed.business.preview_token, undefined);
  assert.equal(parsed.business.review_token, undefined);
  assert.equal(parsed.business.booking_token, undefined);
  assert.equal(parsed.business.provider_account_id, undefined);
  assert.equal(parsed.business.modules[1].config, undefined);
  assert.equal(parsed.quotes[0].token, undefined);
  assert.equal(parsed.quotes[0].token_used_at, undefined);
  assert.equal(parsed.invoices[0].token, undefined);
  assert.equal(parsed.visits[0].manage_token, undefined);
  assert.equal(parsed.files[0].storage_path, undefined);
  assert.equal(parsed.files[0].download_url, undefined);
  assert.equal(parsed.automations[0].steps[0].api_key, undefined);
  assert.equal(parsed.automations[0].steps[0].templateId, undefined);

  assert.equal(parsed.contacts[0].custom_fields.api_key, undefined);
  assert.equal(parsed.contacts[0].custom_fields.favorite, "tea");
  assert.equal(parsed.contacts[0].custom_fields.note, SECRET_REDACTION);
  assert.equal(parsed.custom_field_values[1].value_text, SECRET_REDACTION);

  const forbiddenKey =
    /token|secret|passw|api[_-]?key|apikey|private[_-]?key|access[_-]?key|credential|authorization|storage[_-]?path|download[_-]?url|signed[_-]?url|provider[_-]?account|(^|[_-])key([_-]|$)/i;
  function walkKeys(value, path) {
    if (Array.isArray(value)) {
      value.forEach((entry, index) => walkKeys(entry, `${path}[${index}]`));
      return;
    }
    if (value && typeof value === "object") {
      for (const [key, entry] of Object.entries(value)) {
        assert.equal(forbiddenKey.test(key), false, `${path}.${key} is a secret-shaped key`);
        walkKeys(entry, `${path}.${key}`);
      }
    }
  }
  walkKeys(parsed, "export");

  assert.deepEqual(scrubSecrets({ ok: "plain", token: "x", nested: { api_key: "y" } }), {
    ok: "plain",
    nested: {},
  });
});

test("a failed read stops the stream instead of finishing a partial file", async () => {
  const { failure, parsed } = await readExport(
    {},
    { ...DATASET, errors: { contacts: "contacts read failed" } },
  );
  assert.equal(parsed, null);
  assert.ok(failure, "the stream throws");
  assert.equal(failure.code, "CRM_DATA_FAILED");
});

test("an RPC failure stops the stream too", async () => {
  const { failure, parsed } = await readExport({}, { ...DATASET, rpcError: true });
  assert.equal(parsed, null);
  assert.ok(failure);
  assert.equal(failure.code, "CRM_DATA_FAILED");
});

test("the copy strings are exact and wired into the card, toast and route", () => {
  assert.equal(DATA_EXPORT_COPY.title, "Data");
  assert.equal(DATA_EXPORT_COPY.download, "Download my data");
  assert.equal(
    DATA_EXPORT_COPY.ownerOnly,
    "Only the business owner can download the data.",
  );
  assert.equal(DATA_EXPORT_COPY.loading, "Building your file...");
  assert.equal(DATA_EXPORT_COPY.failed, "The file could not be made. Try again.");

  const building = TOAST_COPY.dataExportBuilding();
  assert.equal(building.type, "loading");
  assert.equal(building.title, "Building your file...");
  assert.equal(building.duration, null);
  const ready = TOAST_COPY.dataExportReady("pr-axis-acme-2026-12-21.json");
  assert.equal(ready.type, "success");
  assert.equal(ready.title, "Data exported");
  assert.equal(ready.message, "pr-axis-acme-2026-12-21.json downloaded.");

  const card = readFileSync("components/client/settings/DataExportCard.tsx", "utf8");
  for (const required of [
    '"/settings/data/export"',
    "toast.show(TOAST_COPY.dataExportBuilding())",
    "toast.show(TOAST_COPY.dataExportReady(filename))",
    "setError(DATA_EXPORT_COPY.failed)",
    "DATA_EXPORT_COPY.ownerOnly",
    "DATA_EXPORT_COPY.download",
    "min-h-11",
    "response.ok",
    "response.blob()",
    'type="button"',
  ]) {
    assert.ok(card.includes(required), `the card must include ${required}`);
  }
  assert.ok(
    card.indexOf("toast.show(TOAST_COPY.dataExportBuilding())") <
      card.indexOf("await fetch("),
    "the loading toast shows at once, before the fetch answers",
  );
  assert.ok(
    card.indexOf("response.ok") < card.indexOf("link.click()"),
    "the file is offered only after the server answers",
  );
  assert.ok(
    card.indexOf("await response.blob()") < card.indexOf("link.click()"),
    "the whole file is in hand before the download starts",
  );
  assert.ok(
    card.indexOf("link.click()") < card.indexOf("toast.show(TOAST_COPY.dataExportReady(filename))"),
    "the success toast waits for the server file",
  );

  const route = readFileSync("app/(client)/settings/data/export/route.ts", "utf8");
  for (const required of [
    "getClientSession",
    'can(session.data.role, "data.export")',
    "const { tenant } = session.data",
    "tenantDataExportChunks(supabase, tenant.id)",
    "dataExportFilename(tenant.slug, date)",
    "ReadableStream",
    "application/json; charset=utf-8",
    "content-disposition",
    "private, no-store",
    "x-content-type-options",
    "DATA_EXPORT_COPY.failed",
    "DATA_EXPORT_COPY.ownerOnly",
  ]) {
    assert.ok(route.includes(required), `the route must include ${required}`);
  }
  assert.ok(
    route.includes('new URL(request.url).searchParams.get("format")'),
    "only the file format comes from the request",
  );
  assert.ok(route.includes("const { tenant } = session.data;"), "the tenant comes from the session");
  assert.match(route, /export async function GET\(request: Request\): Promise<Response>/);
  assert.match(route, /export const runtime = "nodejs"/);
  assert.match(route, /export const dynamic = "force-dynamic"/);

  const page = readFileSync("app/(client)/settings/page.tsx", "utf8");
  assert.match(page, /<DataExportCard canDownload=\{can\(role, "data\.export"\)\} \/>/);
  for (const kept of ["Open Users", "Invite member", "CloseAccountCard", "Open Your fields", "Plan and payment", "Open Integrations"]) {
    assert.ok(page.includes(kept), `the Settings page keeps ${kept}`);
  }

  const exporter = readFileSync("lib/db/tenant-data-export.ts", "utf8");
  assert.match(
    exporter,
    /export async function\* tenantDataExportChunks\(\s*supabase: SupabaseClient,\s*tenantId: string,/,
  );
  assert.equal(exporter.includes("searchParams"), false);
  assert.equal(exporter.includes("tenant_credentials"), false, "credential rows are never read");
  assert.equal(
    (exporter.match(/\.eq\("tenant_id", tenantId\)/g) ?? []).length >= 18,
    true,
    "every tenant table read carries the session tenant id",
  );
  for (const table of [
    "contacts",
    "companies",
    "opportunities",
    "quotes",
    "customer_invoices",
    "customer_invoice_payments",
    "appointments",
    "tasks",
    "projects",
    "services",
    "email_templates",
    "custom_field_defs",
    "custom_field_values",
    "automations",
    "module_entitlements",
    "record_files",
  ]) {
    assert.ok(
      exporter.includes(`.from("${table}")`),
      `the exporter names ${table} in a tenant-scoped chain`,
    );
  }
  assert.equal(
    exporter.includes("storage_path"),
    false,
    "file storage paths are never selected or exported",
  );
});
