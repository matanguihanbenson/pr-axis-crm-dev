import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * Custom fields, person slice: one card per record type, the owner's order,
 * typed values, a refusal for a bad value, 20 fields, and a 30-day rest for a
 * field that was set aside.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP custom fields gate: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const db = connectDatabase(databaseUrl);
const stamp = Date.now();
const now = new Date().toISOString();

let tenantA;
let tenantB;
let ana;
let session;

const sessionModule = await import("@/lib/auth/session");
mock.module("@/lib/auth/session", () => ({ ...sessionModule, getClientSession: async () => session }));
const supabaseModule = await import("@/lib/supabase/server");
mock.module("@/lib/supabase/server", () => ({ ...supabaseModule, getServerSupabase: async () => service }));

const {
  addField,
  checkValue,
  checkWrites,
  listFieldDefs,
  readRecordFields,
  restoreField,
  retireField,
  saveRecordFields,
  sweepRetired,
  valueWords,
  FIELD_LIMIT,
} = await import("@/lib/db/custom-fields");
const { addFieldAction, restoreFieldAction, retireFieldAction } = await import("@/app/(client)/settings/fields/actions");

async function tenant(label) {
  const row = await service
    .from("tenants")
    .insert({
      business_name: `Fields QA ${label} ${stamp}`,
      slug: `fields-qa-${label}-${stamp}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      phone_number: `+1555${String(stamp).slice(-5)}${label === "a" ? "1" : "2"}`,
      timezone: "UTC",
      currency_code: "USD",
      a2p_status: "not_required",
    })
    .select("id")
    .single();
  assert.equal(row.error, null, String(row.error));
  return row.data.id;
}

async function person(tenantId, name) {
  const row = await service
    .from("contacts")
    .insert({
      tenant_id: tenantId,
      name,
      phone: `+1555${String(stamp).slice(-4)}${Math.floor(Math.random() * 900)}`,
      source: "manual",
      lifecycle: "won",
      won_at: now,
      last_activity_at: now,
      tags: [],
      booked: false,
      no_show: false,
      job_done: false,
      review_left: false,
    })
    .select("id")
    .single();
  assert.equal(row.error, null, String(row.error));
  return row.data.id;
}

const actor = { userId: crypto.randomUUID(), role: "client_admin" };
const rateTenants = [];

async function rateTenant(label) {
  const row = await service
    .from("tenants")
    .insert({
      business_name: `Fields Rate ${label} ${stamp}`,
      slug: `fields-rate-${label}-${stamp}-${crypto.randomUUID().slice(0, 8)}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      phone_number: `+1555${String(stamp).slice(-5)}${String(Math.floor(Math.random() * 900) + 100)}`,
      timezone: "UTC",
      currency_code: "USD",
      a2p_status: "not_required",
    })
    .select("id")
    .single();
  assert.equal(row.error, null, String(row.error));
  rateTenants.push(row.data.id);
  return row.data.id;
}

beforeAll(async () => {
  tenantA = await tenant("a");
  tenantB = await tenant("b");
  ana = await person(tenantA, "Ana Cruz");
  session = {
    ok: true,
    data: {
      userId: actor.userId,
      role: "client_admin",
      tenant: { id: tenantA },
      profile: { role: "client_admin", tenant_id: tenantA },
    },
  };
});

afterAll(async () => {
  for (const tenantId of [tenantA, tenantB, ...rateTenants].filter(Boolean)) {
    await db`delete from public.audit_log where tenant_id = ${tenantId}`;
    await service.from("tenants").delete().eq("id", tenantId);
  }
  await db.close();
});

test("a field shows on the person page, in the owner's order, and only on a person", async () => {
  await addField(service, tenantA, actor, { label: "Bike size", type: "text", choices: [], isRequired: false });
  await addField(service, tenantA, actor, { label: "Serial", type: "text", choices: [], isRequired: false });

  const personFields = await readRecordFields(service, tenantA, "person", ana, "USD");
  assert.equal(personFields.ok, true);
  if (!personFields.ok) return;
  assert.deepEqual(personFields.data.fields.map((field) => field.label), ["Bike size", "Serial"]);

  const dealFields = await readRecordFields(service, tenantA, "deal", ana, "USD");
  assert.equal(dealFields.ok, true);
  if (!dealFields.ok) return;
  assert.equal(dealFields.data.fields.length, 0, "a person field shows on no other record type");

  const card = readFileSync("components/client/ContactFields.tsx", "utf8");
  assert.match(card, /Your fields/);
  const page = readFileSync("app/(client)/contacts/[id]/page.tsx", "utf8");
  assert.match(page, /readRecordFields\(supabase, tenantId, "person"/);
});

test("each type reads as it should", async () => {
  assert.equal(valueWords({ type: "money" }, "18050", "USD"), "$180.50");
  assert.equal(valueWords({ type: "money" }, "18000", "USD"), "$180");
  assert.equal(valueWords({ type: "date" }, "2026-12-18", "USD"), "18 Dec 2026");
  assert.equal(valueWords({ type: "yesno" }, "yes", "USD"), "Yes");
  assert.equal(valueWords({ type: "number" }, "42", "USD"), "42");
  assert.equal(valueWords({ type: "text" }, null, "USD"), "Not filled in");
});

test("a required field refuses and an optional empty one saves", async () => {
  const required = { type: "text", label: "How they found us", choices: [], is_required: true };
  const refused = checkValue(required, "");
  assert.equal(refused.ok, false);
  if (!refused.ok) assert.equal(refused.error, "Add a value for How they found us, or set the field aside.");

  const optional = { type: "text", label: "Bike size", choices: [], is_required: false };
  const saved = checkValue(optional, "");
  assert.equal(saved.ok, true);
});

test("a bad value is refused with one plain sentence for each type", async () => {
  const money = checkValue({ type: "money", label: "Deposit", choices: [], is_required: false }, "ten dollars");
  assert.equal(money.ok, false);
  if (!money.ok) assert.equal(money.error, "Enter a price for Deposit, such as 180 or 180.50.");

  const date = checkValue({ type: "date", label: "Bought on", choices: [], is_required: false }, "18/12/2026");
  assert.equal(date.ok, false);
  if (!date.ok) assert.equal(date.error, "Enter a date for Bought on, such as 18 Dec 2026.");

  const number = checkValue({ type: "number", label: "Gears", choices: [], is_required: false }, "seven");
  assert.equal(number.ok, false);
  if (!number.ok) assert.equal(number.error, "Enter a number for Gears.");

  const choice = checkValue({ type: "choice", label: "Size", choices: ["Small", "Large"], is_required: false }, "Medium");
  assert.equal(choice.ok, false);
  if (!choice.ok) assert.equal(choice.error, "Choose one of the choices for Size.");

  const noChoices = checkValue({ type: "choice", label: "Size", choices: [], is_required: false }, "Small");
  assert.equal(noChoices.ok, false);
  if (!noChoices.ok) assert.equal(noChoices.error, "Add choices for Size before you save a value.");

  const ok = checkValue({ type: "money", label: "Deposit", choices: [], is_required: false }, "180.50");
  assert.equal(ok.ok, true);
  if (ok.ok) assert.equal(ok.data, "18050");

  const writes = checkWrites([{ id: "f", record_type: "person", label: "Gears", type: "number", choices: [], is_required: false, position: 1, retired_at: null }], { f: "seven" });
  assert.equal(writes.ok, false);
});

test("a value is saved and read back for the person", async () => {
  const defs = await readRecordFields(service, tenantA, "person", ana, "USD");
  assert.equal(defs.ok, true);
  if (!defs.ok) return;
  const bike = defs.data.fields.find((field) => field.label === "Bike size");
  assert.ok(bike);
  const writes = checkWrites(defs.data.fields, { [bike.id]: "54 cm" });
  assert.equal(writes.ok, true);
  if (!writes.ok) return;
  const saved = await saveRecordFields(service, tenantA, writes.data, ana);
  assert.equal(saved.ok, true);

  const after = await readRecordFields(service, tenantA, "person", ana, "USD");
  assert.equal(after.ok, true);
  if (!after.ok) return;
  assert.equal(after.data.fields.find((field) => field.label === "Bike size")?.value, "54 cm");
});

test("the limit closes the add press at 20", async () => {
  const fields = await listFieldDefs(service, tenantA, "person");
  assert.equal(fields.ok, true);
  if (!fields.ok) return;
  let count = fields.data.active.length;
  while (count < FIELD_LIMIT) {
    const added = await addField(service, tenantA, actor, {
      label: `Field ${count + 1}`,
      type: "text",
      choices: [],
      isRequired: false,
    });
    assert.equal(added.ok, true);
    count += 1;
  }
  const over = await addField(service, tenantA, actor, { label: "One too many", type: "text", choices: [], isRequired: false });
  assert.equal(over.ok, false);
  if (!over.ok) {
    assert.equal(
      over.error.message,
      "You have used all 20 fields for a person on Growth; contact pr-axis to raise it.",
    );
  }
});

test("a retired field disappears, comes back in 30 days, and the sweep takes it after", async () => {
  const fields = await listFieldDefs(service, tenantA, "person");
  assert.equal(fields.ok, true);
  if (!fields.ok) return;
  const target = fields.data.active[0];

  const retired = await retireField(service, tenantA, actor, target.id);
  assert.equal(retired.ok, true);
  const hidden = await listFieldDefs(service, tenantA, "person");
  assert.equal(hidden.ok, true);
  if (!hidden.ok) return;
  assert.equal(hidden.data.active.some((field) => field.id === target.id), false);
  assert.equal(hidden.data.retired.some((field) => field.id === target.id), true);

  const restored = await restoreField(service, tenantA, actor, target.id);
  assert.equal(restored.ok, true);
  const back = await listFieldDefs(service, tenantA, "person");
  assert.equal(back.ok, true);
  if (!back.ok) return;
  assert.equal(back.data.active.some((field) => field.id === target.id), true, "the field comes back");

  await retireField(service, tenantA, actor, target.id);
  await db`update public.custom_field_defs set retired_at = now() - interval '31 days' where id = ${target.id}`;
  await sweepRetired(service, tenantA);
  const gone = await listFieldDefs(service, tenantA, "person");
  assert.equal(gone.ok, true);
  if (!gone.ok) return;
  assert.equal(gone.data.retired.some((field) => field.id === target.id), false, "the sweep removes the field");
});

test("another business reads nothing, and a value is not written against its record", async () => {
  const otherField = await addField(service, tenantB, { userId: crypto.randomUUID(), role: "client_admin" }, {
    label: "Their field",
    type: "text",
    choices: [],
    isRequired: false,
  });
  assert.equal(otherField.ok, true);

  const mine = await readRecordFields(service, tenantA, "person", ana, "USD");
  assert.equal(mine.ok, true);
  if (!mine.ok) return;
  assert.equal(mine.data.fields.some((field) => field.label === "Their field"), false);

  const foreign = await listFieldDefs(service, tenantB, "deal");
  assert.equal(foreign.ok, true);

  const crosses = await service.from("custom_field_values").insert({
    tenant_id: tenantA,
    field_id: otherField.data.id,
    record_id: ana,
    value_text: "leak",
  });
  assert.notEqual(crosses.error, null, "a value cannot point at another business's field");
});

test("an admin does not reach the screen and its writes", async () => {
  session = {
    ok: true,
    data: {
      userId: crypto.randomUUID(),
      role: "praxis_admin",
      tenant: { id: tenantA },
      profile: { role: "praxis_admin", tenant_id: null },
    },
  };
  const fields = await listFieldDefs(service, tenantA, "person");
  assert.equal(fields.ok, true);
  if (!fields.ok) return;
  const refused = await retireFieldAction(fields.data.active[0]?.id ?? crypto.randomUUID());
  assert.equal(refused.error, "Your role cannot change your fields.");

  const page = readFileSync("app/(client)/settings/fields/page.tsx", "utf8");
  assert.match(page, /role !== "client_admin" && role !== "client_user"/);
  session = {
    ok: true,
    data: {
      userId: actor.userId,
      role: "client_admin",
      tenant: { id: tenantA },
      profile: { role: "client_admin", tenant_id: tenantA },
    },
  };
});

test("add, set aside and restore field actions work for a normal member in one minute", async () => {
  const tenantId = await rateTenant("normal");
  const userId = crypto.randomUUID();
  session = {
    ok: true,
    data: {
      userId,
      role: "client_admin",
      tenant: { id: tenantId },
      profile: { role: "client_admin", tenant_id: tenantId },
    },
  };

  const added = await addFieldAction({
    label: "Bike size",
    type: "text",
    choices: [],
    isRequired: false,
  });
  assert.equal(added.error, null);
  const fields = await listFieldDefs(service, tenantId, "person");
  assert.equal(fields.ok, true);
  if (!fields.ok) return;
  const fieldId = fields.data.active[0]?.id;
  assert.ok(fieldId);
  assert.equal((await retireFieldAction(fieldId)).error, null);
  assert.equal((await restoreFieldAction(fieldId)).error, null);
});

test("an add-field press over the per-member minute limit refuses and creates nothing", async () => {
  const tenantId = await rateTenant("limit-action");
  const userId = crypto.randomUUID();
  session = {
    ok: true,
    data: {
      userId,
      role: "client_admin",
      tenant: { id: tenantId },
      profile: { role: "client_admin", tenant_id: tenantId },
    },
  };

  for (let index = 0; index < 20; index += 1) {
    const spent = await addFieldAction({
      label: "Blood type",
      type: "text",
      choices: [],
      isRequired: false,
    });
    assert.equal(
      spent.error,
      "The field named Blood type was not added. This kind of information is not kept.",
      `field press ${index + 1} is counted`,
    );
  }

  const refused = await addFieldAction({
    label: "Late field",
    type: "text",
    choices: [],
    isRequired: false,
  });
  assert.equal(refused.error, "Too many requests. Try again in a minute.");

  const fields = await listFieldDefs(service, tenantId, "person");
  assert.equal(fields.ok, true);
  if (!fields.ok) return;
  assert.equal(fields.data.active.length, 0);
  assert.equal(
    fields.data.active.some((field) => field.label === "Late field"),
    false,
    "the refused add creates no field",
  );
});
