import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * Plan limits engine. Proves the approved ceilings are read at runtime from
 * system_settings, every count gate refuses with one plain sentence and allows
 * below the ceiling, feature gates follow the plan, the 80% line and full line
 * share one helper, downgrade keeps all data, and one business cannot read or
 * act on another business's counts.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !anonKey || !serviceKey || !databaseUrl) {
  console.log("SKIP plan limits test: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

const {
  readPlanLimitState,
  checkTenantLimit,
  planLimitRefusal,
  planFeatureRefusal,
  readPlanLimitLine,
  hasPlanFeature,
} = await import("@/lib/db/limits");
const { checkLimit, planLimitLine, effectiveLimit } = await import("@/lib/limits");
const { addField } = await import("@/lib/db/custom-fields");

const service = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const db = connectDatabase(databaseUrl);
const stamp = Date.now();
const DAY = "2026-12-15";
const MB = 1024 * 1024;

const tenants = [];
const users = [];
const originalSettings = new Map();

let tenantStarter;
let tenantGrowth;
let tenantAgency;
let ownerStarter;
let ownerGrowth;
let ownerAgency;
let starterInvoiceId;

async function setSetting(key, value) {
  const { error } = await service.from("system_settings").upsert({ key, value }, { onConflict: "key" });
  assert.equal(error, null, String(error));
}

async function makeTenant(label, plan) {
  const { data, error } = await service
    .from("tenants")
    .insert({
      business_name: `Plan QA ${label} ${stamp}`,
      slug: `plan-qa-${label}-${stamp}`,
      status: "active",
      plan,
      provider: "plivo",
      timezone: "UTC",
      currency_code: "USD",
      contact_name: `Owner ${label}`,
      contact_email: `owner-${label}-${stamp}@example.com`,
      contact_phone: "+15550101010",
      notify_email: `alerts-${label}-${stamp}@example.com`,
      notify_phone: "+15550101011",
    })
    .select("*")
    .single();
  assert.equal(error, null, String(error));
  tenants.push(data.id);
  return data;
}

async function makeUser(tenantRow, label, role = "client_admin") {
  const email = `plan-${label}-${stamp}@example.com`;
  const password = `Plan-${stamp}`;
  const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
  assert.equal(created.error, null, String(created.error));
  const user = created.data.user;
  users.push(user.id);
  const member = await service.from("tenant_members").insert({
    user_id: user.id,
    tenant_id: tenantRow.id,
    role,
  });
  assert.equal(member.error, null, String(member.error));
  const profile = await service
    .from("profiles")
    .update({
      email,
      full_name: `Person ${label}`,
      tenant_id: tenantRow.id,
      active_tenant_id: tenantRow.id,
      role,
    })
    .eq("id", user.id);
  assert.equal(profile.error, null, String(profile.error));

  const auth = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const signed = await auth.auth.signInWithPassword({ email, password });
  assert.equal(signed.error, null, String(signed.error));
  return { id: user.id, email, role, client: auth };
}

async function insertRows(table, rows) {
  if (rows.length === 0) return;
  const { error } = await service.from(table).insert(rows);
  assert.equal(error, null, `${table}: ${error}`);
}

async function insertInvoices(rows) {
  const ids = [];
  for (const row of rows) {
    const [inserted] = await db`
      insert into public.customer_invoices (tenant_id, number, issue_date, due_date)
      values (${row.tenant_id}, ${row.number}, ${row.issue_date}, ${row.due_date})
      returning id
    `;
    ids.push(inserted.id);
  }
  return ids;
}

async function rowsFor(tenantId, table) {
  const { count, error } = await service
    .from(table)
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", tenantId);
  assert.equal(error, null, `${table}: ${error}`);
  return count ?? 0;
}

beforeAll(async () => {
  const migration = readFileSync("supabase/migrations/20261215015500_plan_limits.sql", "utf8");
  await db.unsafe(migration);

  const saved = await service
    .from("system_settings")
    .select("key, value")
    .in("key", ["contact_limit_starter", "custom_field_limit_starter"]);
  assert.equal(saved.error, null, String(saved.error));
  for (const row of saved.data ?? []) originalSettings.set(row.key, row.value);

  tenantStarter = await makeTenant("starter", "starter");
  tenantGrowth = await makeTenant("growth", "crm_system");
  tenantAgency = await makeTenant("agency", "full_automate");
  ownerStarter = await makeUser(tenantStarter, "starter-owner");
  ownerGrowth = await makeUser(tenantGrowth, "growth-owner");
  ownerAgency = await makeUser(tenantAgency, "agency-owner");

  // Starter is filled to every approved ceiling.
  await insertRows(
    "contacts",
    Array.from({ length: 200 }, (_, index) => ({
      tenant_id: tenantStarter.id,
      name: `Starter contact ${index + 1}`,
    })),
  );

  const invoiceRows = Array.from({ length: 5 }, (_, index) => ({
    tenant_id: tenantStarter.id,
    number: `PLAN-${stamp}-${index + 1}`,
    issue_date: "2026-12-15",
    due_date: "2026-12-30",
  }));
  const insertedInvoiceIds = await insertInvoices(invoiceRows);
  starterInvoiceId = insertedInvoiceIds[0];

  await insertRows(
    "customer_invoice_files",
    Array.from({ length: 10 }, (_, index) => ({
      tenant_id: tenantStarter.id,
      invoice_id: starterInvoiceId,
      storage_path: `plan-limits/${stamp}/starter-${index + 1}.pdf`,
      name: `starter-file-${index + 1}.pdf`,
      size_bytes: 10 * MB,
      mime_type: "application/pdf",
      added_by: ownerStarter.id,
    })),
  );

  await insertRows("lead_found_search_usage", [{ tenant_id: tenantStarter.id, used_on: DAY, used: 3 }]);

  await insertRows(
    "custom_field_defs",
    Array.from({ length: 5 }, (_, index) => ({
      tenant_id: tenantStarter.id,
      record_type: "person",
      label: `Starter field ${index + 1}`,
      type: "text",
      choices: [],
      is_required: false,
      position: index + 1,
      created_by: ownerStarter.id,
    })),
  );

  await insertRows(
    "mail_send_ledger",
    Array.from({ length: 300 }, () => ({ tenant_id: tenantStarter.id, cost_micros: 0 })),
  );

  // Growth has one contact and one open invite, so pass tests use real counts.
  await insertRows("contacts", [{ tenant_id: tenantGrowth.id, name: "Growth contact 1" }]);
  await insertRows("tenant_invites", [
    {
      tenant_id: tenantGrowth.id,
      email: `pending-${stamp}@example.com`,
      role: "client_user",
      invited_by: ownerGrowth.id,
      token_hash: `plan-invite-${stamp}`,
    },
  ]);
});

afterAll(async () => {
  for (const [key, value] of originalSettings) {
    await service.from("system_settings").upsert({ key, value }, { onConflict: "key" });
  }
  for (const tenantId of tenants) {
    await service.from("audit_log").delete().eq("tenant_id", tenantId);
    await service.from("health_events").delete().eq("tenant_id", tenantId);
  }
  for (const userId of users) {
    await service.from("business_slots").delete().eq("user_id", userId);
  }
  for (const tenantId of tenants) {
    await service.from("tenants").delete().eq("id", tenantId);
  }
  for (const userId of users) {
    await service.auth.admin.deleteUser(userId).catch(() => undefined);
  }
  await db.close();
});

test("approved ceilings and feature flags are read at runtime for all three plans", async () => {
  const starter = await readPlanLimitState(service, tenantStarter.id, { day: DAY });
  assert.equal(starter.ok, true, starter.ok ? "" : starter.error.message);
  if (!starter.ok) return;
  assert.equal(starter.data.plan, "starter");
  assert.deepEqual(starter.data.limits, {
    businesses: 1,
    staff_seats: 1,
    contacts: 200,
    invoices_month: 5,
    find_searches_day: 3,
    find_search_rows: 10,
    custom_fields: 5,
    files_mb: 100,
    emails_month: 300,
  });
  assert.deepEqual(starter.data.features, {
    email_branding: false,
    invoice_pdf_attachment: false,
    automations: false,
    store: false,
  });
  assert.equal(starter.data.usage.businesses, 1);
  assert.equal(starter.data.usage.staff_seats, 1);
  assert.equal(starter.data.usage.contacts, 200);
  assert.equal(starter.data.usage.invoices_month, 5);
  assert.equal(starter.data.usage.find_searches_day, 3);
  assert.deepEqual(starter.data.usage.custom_fields, { person: 5, deal: 0, company: 0 });
  assert.equal(starter.data.usage.files_bytes, 100 * MB);
  assert.equal(starter.data.usage.emails_month, 300);

  const growth = await readPlanLimitState(service, tenantGrowth.id, { day: DAY });
  assert.equal(growth.ok, true, growth.ok ? "" : growth.error.message);
  if (!growth.ok) return;
  assert.deepEqual(growth.data.limits, {
    businesses: 3,
    staff_seats: 3,
    contacts: 5000,
    invoices_month: "unlimited",
    find_searches_day: 20,
    find_search_rows: 50,
    custom_fields: 20,
    files_mb: 500,
    emails_month: 2000,
  });
  assert.deepEqual(growth.data.features, {
    email_branding: true,
    invoice_pdf_attachment: true,
    automations: true,
    store: true,
  });
  assert.equal(growth.data.usage.staff_seats, 2, "owner plus one open invite uses two seats");
  assert.equal(growth.data.usage.contacts, 1);

  const agency = await readPlanLimitState(service, tenantAgency.id, { day: DAY });
  assert.equal(agency.ok, true, agency.ok ? "" : agency.error.message);
  if (!agency.ok) return;
  assert.deepEqual(agency.data.limits, {
    businesses: 10,
    staff_seats: 10,
    contacts: 50000,
    invoices_month: "unlimited",
    find_searches_day: 40,
    find_search_rows: 50,
    custom_fields: 20,
    files_mb: 1024,
    emails_month: 5000,
  });
  assert.equal(agency.data.features.automations, true);
});

test("changing a system_settings row changes the answer with no code change", async () => {
  await setSetting("contact_limit_starter", "7");
  try {
    const state = await readPlanLimitState(service, tenantStarter.id, { day: DAY });
    assert.equal(state.ok, true, state.ok ? "" : state.error.message);
    if (!state.ok) return;
    assert.equal(state.data.limits.contacts, 7);
  } finally {
    await setSetting("contact_limit_starter", "200");
  }
  const restored = await readPlanLimitState(service, tenantStarter.id, { day: DAY });
  assert.equal(restored.ok, true);
  if (restored.ok) assert.equal(restored.data.limits.contacts, 200);
});

test("every Starter ceiling refuses at the limit and names the count and Growth", async () => {
  const cases = [
    ["contacts", { add: 1 }, "You have used all 200 contacts on Starter; upgrade to Growth for 5,000 contacts."],
    [
      "invoices_month",
      { add: 1 },
      "You have used all 5 invoices this month on Starter; upgrade to Growth for unlimited invoices this month.",
    ],
    [
      "find_searches_day",
      { add: 1, day: DAY },
      "You have used all 3 Find clients searches today on Starter; upgrade to Growth for 20 Find clients searches today.",
    ],
    [
      "custom_fields",
      { add: 1, recordType: "person" },
      "You have used all 5 fields for a person on Starter; upgrade to Growth for 20 fields for a person.",
    ],
    [
      "files_mb",
      { bytes: 1 },
      "You have used all 100 MB of files on Starter; upgrade to Growth for 500 MB of files.",
    ],
    [
      "emails_month",
      { add: 1 },
      "You have used all 300 emails this month on Starter; upgrade to Growth for 2,000 emails this month.",
    ],
    [
      "staff_seats",
      { add: 1 },
      "You have used all 1 staff seat on Starter; upgrade to Growth for 3 staff seats.",
    ],
    [
      "businesses",
      { add: 1 },
      "You have used all 1 business on Starter; upgrade to Growth for 3 businesses or add a slot.",
    ],
    [
      "find_search_rows",
      { add: 11 },
      "This search shows up to 10 rows per search on Starter; upgrade to Growth for 50 rows per search.",
    ],
  ];

  for (const [key, options, expected] of cases) {
    const checked = await checkTenantLimit(service, tenantStarter.id, key, options);
    assert.equal(checked.ok, true, `${key}: ${checked.ok ? "" : checked.error.message}`);
    if (!checked.ok) continue;
    assert.equal(checked.data.allowed, false, `${key} is refused at the Starter ceiling`);
    assert.equal(checked.data.refusal, expected, `${key} refusal sentence`);
    assert.equal(await planLimitRefusal(service, tenantStarter.id, key, options), expected, `${key} one-line gate`);
  }

  // Reading the state and checking a zero add still works while at or over limit.
  const state = await readPlanLimitState(service, tenantStarter.id, { day: DAY });
  assert.equal(state.ok, true);
  const noAdd = await checkTenantLimit(service, tenantStarter.id, "contacts", { add: 0 });
  assert.equal(noAdd.ok, true);
  if (noAdd.ok) assert.equal(noAdd.data.allowed, true);
});

test("each gate passes below the ceiling on Growth, and unlimited invoices never refuse", async () => {
  const passes = [
    ["contacts", { add: 1 }, 1],
    ["invoices_month", { add: 100000 }, 0],
    ["find_searches_day", { add: 1, day: DAY }, 0],
    ["custom_fields", { add: 1, recordType: "deal" }, 0],
    ["files_mb", { bytes: 10 * MB }, 0],
    ["emails_month", { add: 1 }, 0],
    ["staff_seats", { add: 1 }, 2],
    ["businesses", { add: 1 }, 1],
  ];
  for (const [key, options, expectedUsed] of passes) {
    const checked = await checkTenantLimit(service, tenantGrowth.id, key, options);
    assert.equal(checked.ok, true, `${key}: ${checked.ok ? "" : checked.error.message}`);
    if (!checked.ok) continue;
    assert.equal(checked.data.allowed, true, `${key} passes on Growth`);
    assert.equal(checked.data.refusal, null);
    assert.equal(checked.data.used, expectedUsed, `${key} used count`);
    assert.equal(await planLimitRefusal(service, tenantGrowth.id, key, options), null);
  }

  const rows = await checkTenantLimit(service, tenantGrowth.id, "find_search_rows", { add: 50 });
  assert.equal(rows.ok, true);
  if (rows.ok) assert.equal(rows.data.allowed, true);

  const state = await readPlanLimitState(service, tenantGrowth.id, { day: DAY });
  assert.equal(state.ok, true);
  if (state.ok) {
    const oneFewer = {
      ...state.data,
      usage: { ...state.data.usage, contacts: 4999 },
    };
    assert.equal(checkLimit(oneFewer, "contacts").allowed, true);
    const atLimit = {
      ...state.data,
      usage: { ...state.data.usage, contacts: 5000 },
    };
    assert.equal(checkLimit(atLimit, "contacts").allowed, false);
    assert.equal(
      checkLimit(atLimit, "contacts").refusal,
      "You have used all 5,000 contacts on Growth; upgrade to Agency for 50,000 contacts.",
    );
  }
});

test("Starter feature gates refuse branding, PDF attachments, automations and store buying", async () => {
  const expected = {
    email_branding: "Email branding is not included in Starter; upgrade to Growth to use it.",
    invoice_pdf_attachment: "Invoice PDF attachment is not included in Starter; upgrade to Growth to use it.",
    automations: "Automations is not included in Starter; upgrade to Growth to use it.",
    store: "Store buying is not included in Starter; upgrade to Growth to use it.",
  };
  for (const [feature, sentence] of Object.entries(expected)) {
    assert.equal(await planFeatureRefusal(service, tenantStarter.id, feature), sentence, feature);
    assert.equal(await hasPlanFeature(service, tenantStarter.id, feature), false, feature);
    assert.equal(await planFeatureRefusal(service, tenantGrowth.id, feature), null, `${feature} Growth`);
    assert.equal(await planFeatureRefusal(service, tenantAgency.id, feature), null, `${feature} Agency`);
    assert.equal(await hasPlanFeature(service, tenantGrowth.id, feature), true, `${feature} Growth bool`);
  }
});

test("the shared line is quiet at 80%, full with an upgrade press at the ceiling, and silent below", async () => {
  const full = await readPlanLimitLine(service, tenantStarter.id, "contacts");
  assert.equal(full?.tone, "full");
  assert.equal(
    full?.text,
    "You have used all 200 contacts on Starter; upgrade to Growth for 5,000 contacts.",
  );
  assert.equal(full?.showUpgrade, true);
  assert.equal(full?.upgradePlan, "crm_system");
  assert.equal(full?.upgradeLabel, "Upgrade");

  const state = await readPlanLimitState(service, tenantStarter.id, { day: DAY });
  assert.equal(state.ok, true);
  if (!state.ok) return;
  const at80 = {
    ...state.data,
    usage: { ...state.data.usage, contacts: 160 },
  };
  const quiet = planLimitLine(at80, "contacts");
  assert.equal(quiet?.tone, "quiet");
  assert.equal(quiet?.text, "160 of 200 contacts used");
  assert.equal(quiet?.showUpgrade, false);

  const below = {
    ...state.data,
    usage: { ...state.data.usage, contacts: 159 },
  };
  assert.equal(planLimitLine(below, "contacts"), null);

  const filesAt80 = {
    ...state.data,
    usage: { ...state.data.usage, files_bytes: 80 * MB },
  };
  assert.equal(planLimitLine(filesAt80, "files_mb")?.text, "80 of 100 MB of files used");

  const growth = await readPlanLimitState(service, tenantGrowth.id, { day: DAY });
  assert.equal(growth.ok, true);
  if (growth.ok) assert.equal(planLimitLine(growth.data, "invoices_month"), null);
});

test("custom field add is gated server-side: refused at 5 person fields and writes nothing, allowed per type", async () => {
  const before = await rowsFor(tenantStarter.id, "custom_field_defs");
  const refused = await addField(
    ownerStarter.client,
    tenantStarter.id,
    { userId: ownerStarter.id, role: "client_admin" },
    { label: "Sixth person field", type: "text", choices: [], isRequired: false, recordType: "person" },
  );
  assert.equal(refused.ok, false);
  if (!refused.ok) {
    assert.equal(
      refused.error.message,
      "You have used all 5 fields for a person on Starter; upgrade to Growth for 20 fields for a person.",
    );
  }
  assert.equal(await rowsFor(tenantStarter.id, "custom_field_defs"), before, "a refused add writes no field");

  const deal = await addField(
    ownerStarter.client,
    tenantStarter.id,
    { userId: ownerStarter.id, role: "client_admin" },
    { label: "Deal size", type: "text", choices: [], isRequired: false, recordType: "deal" },
  );
  assert.equal(deal.ok, true, deal.ok ? "" : deal.error.message);
  if (!deal.ok) return;
  const { error } = await service.from("custom_field_defs").delete().eq("id", deal.data.id);
  assert.equal(error, null, String(error));
});

test("opening a paid slot adds business capacity above the Starter base limit", async () => {
  const slot = await service.from("business_slots").insert({
    user_id: ownerStarter.id,
    price_cents: 2500,
    monthly_cents: 1500,
  });
  assert.equal(slot.error, null, String(slot.error));
  try {
    const state = await readPlanLimitState(service, tenantStarter.id, { day: DAY });
    assert.equal(state.ok, true);
    if (state.ok) {
      assert.equal(state.data.usage.business_slots, 1);
      assert.equal(effectiveLimit(state.data, "businesses"), 2);
    }
    assert.equal(await planLimitRefusal(service, tenantStarter.id, "businesses"), null);
  } finally {
    await service.from("business_slots").delete().eq("user_id", ownerStarter.id);
  }
  assert.equal(
    await planLimitRefusal(service, tenantStarter.id, "businesses"),
    "You have used all 1 business on Starter; upgrade to Growth for 3 businesses or add a slot.",
  );
});

test("one business cannot read or act on another business's counts", async () => {
  const own = await readPlanLimitState(ownerStarter.client, tenantStarter.id, { day: DAY });
  assert.equal(own.ok, true, own.ok ? "" : own.error.message);
  if (own.ok) assert.equal(own.data.usage.contacts, 200);

  const other = await readPlanLimitState(ownerStarter.client, tenantGrowth.id, { day: DAY });
  assert.equal(other.ok, false, "reading another business's state is refused");
  const refusal = await planLimitRefusal(ownerStarter.client, tenantGrowth.id, "contacts");
  assert.equal(refusal, "The plan limit could not be checked. Nothing was added. Try again.");
  assert.equal(
    await planFeatureRefusal(ownerStarter.client, tenantGrowth.id, "email_branding"),
    "The plan feature could not be checked. Nothing changed. Try again.",
  );
  assert.equal(await hasPlanFeature(ownerStarter.client, tenantGrowth.id, "email_branding"), false);

  const direct = await ownerStarter.client.rpc("plan_limits_state", {
    p_tenant_id: tenantGrowth.id,
    p_day: DAY,
  });
  assert.ok(direct.error, "the SQL state function refuses a foreign tenant");
});

test("downgrade to Starter keeps all contacts, invoices and files and only stops adding", async () => {
  // Growth gains more than Starter allows.
  await insertRows(
    "contacts",
    Array.from({ length: 204 }, (_, index) => ({
      tenant_id: tenantGrowth.id,
      name: `Growth over-limit contact ${index + 1}`,
    })),
  );
  const invoices = Array.from({ length: 6 }, (_, index) => ({
    tenant_id: tenantGrowth.id,
    number: `PLAN-GROWTH-${stamp}-${index + 1}`,
    issue_date: "2026-12-15",
    due_date: "2026-12-30",
  }));
  const insertedInvoiceIds = await insertInvoices(invoices);
  await insertRows("customer_invoice_files", [
    {
      tenant_id: tenantGrowth.id,
      invoice_id: insertedInvoiceIds[0],
      storage_path: `plan-limits/${stamp}/growth-1.pdf`,
      name: "growth-file-1.pdf",
      size_bytes: MB,
      mime_type: "application/pdf",
      added_by: ownerGrowth.id,
    },
  ]);

  const { error: downgraded } = await service
    .from("tenants")
    .update({ plan: "starter" })
    .eq("id", tenantGrowth.id);
  assert.equal(downgraded, null, String(downgraded));

  try {
    const state = await readPlanLimitState(service, tenantGrowth.id, { day: DAY });
    assert.equal(state.ok, true, state.ok ? "" : state.error.message);
    if (!state.ok) return;
    assert.equal(state.data.plan, "starter");
    assert.equal(state.data.usage.contacts, 205);
    assert.equal(state.data.usage.invoices_month, 6);
    assert.equal(state.data.usage.files_bytes, MB);
    assert.equal(state.data.limits.contacts, 200);

    const contactsRefusal = await planLimitRefusal(service, tenantGrowth.id, "contacts");
    assert.equal(
      contactsRefusal,
      "You have 205 contacts on Starter, more than the 200 contacts included; upgrade to Growth for 5,000 contacts.",
    );
    const invoiceRefusal = await planLimitRefusal(service, tenantGrowth.id, "invoices_month");
    assert.match(invoiceRefusal ?? "", /6 invoices this month/);
    assert.match(invoiceRefusal ?? "", /Starter/);
    assert.match(invoiceRefusal ?? "", /Growth/);

    const line = await readPlanLimitLine(service, tenantGrowth.id, "contacts");
    assert.equal(line?.tone, "full");
    assert.equal(line?.showUpgrade, true);

    // The business still reads every existing row under its own login.
    const readContacts = await ownerGrowth.client
      .from("contacts")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantGrowth.id);
    assert.equal(readContacts.error, null, String(readContacts.error));
    assert.equal(readContacts.count, 205);
    const readInvoices = await ownerGrowth.client
      .from("customer_invoices")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantGrowth.id);
    assert.equal(readInvoices.error, null, String(readInvoices.error));
    assert.equal(readInvoices.count, 6);
    const readFiles = await ownerGrowth.client
      .from("customer_invoice_files")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantGrowth.id);
    assert.equal(readFiles.error, null, String(readFiles.error));
    assert.equal(readFiles.count, 1);
  } finally {
    const { error } = await service.from("tenants").update({ plan: "crm_system" }).eq("id", tenantGrowth.id);
    assert.equal(error, null, String(error));
  }
});
