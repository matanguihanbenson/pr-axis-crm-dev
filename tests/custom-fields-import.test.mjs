import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * Import people into Your fields: a column becomes a new field, fills an
 * existing field, or is skipped. A bad value, an empty name and the 20-field
 * limit refuse the field, never the people. A second import keeps a value that
 * is already there and never doubles it.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP custom fields import gate: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const db = connectDatabase(databaseUrl);
const stamp = Date.now();
const now = new Date().toISOString();

let session;
const tenants = [];

const sessionModule = await import("@/lib/auth/session");
mock.module("@/lib/auth/session", () => ({ ...sessionModule, getClientSession: async () => session }));
const supabaseModule = await import("@/lib/supabase/server");
mock.module("@/lib/supabase/server", () => ({ ...supabaseModule, getServerSupabase: async () => service }));

const { importPeopleAction, previewImportAction } = await import("@/app/(client)/contacts/import/actions");
const { addFieldAction } = await import("@/app/(client)/settings/fields/actions");
const {
  FIELD_LIMIT,
  fieldRoomSentence,
  guessFieldType,
} = await import("@/lib/fields-words");
const { addField, listFieldDefs, saveRecordFields, readRecordFields } = await import("@/lib/db/custom-fields");

const MAP = { name: 0, phone: 1, email: -1, company: -1, tags: -1 };
const actor = { userId: crypto.randomUUID(), role: "client_admin" };

async function tenant(label) {
  const row = await service
    .from("tenants")
    .insert({
      business_name: `Import fields QA ${label} ${stamp}`,
      slug: `import-fields-qa-${label}-${stamp}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      phone_number: `+1555${String(stamp).slice(-5)}${String(tenants.length + 1).padStart(1, "0")}`,
      timezone: "UTC",
      currency_code: "USD",
      a2p_status: "not_required",
    })
    .select("id")
    .single();
  assert.equal(row.error, null, String(row.error));
  tenants.push(row.data.id);
  session = {
    ok: true,
    data: {
      userId: actor.userId,
      role: "client_admin",
      tenant: { id: row.data.id },
      profile: { role: "client_admin", tenant_id: row.data.id },
    },
  };
  return row.data.id;
}

async function person(tenantId, name, phone) {
  const row = await service
    .from("contacts")
    .insert({
      tenant_id: tenantId,
      name,
      phone,
      source: "manual",
      lifecycle: "won",
      won_at: now,
      last_activity_at: now,
      tags: [],
    })
    .select("id")
    .single();
  assert.equal(row.error, null, String(row.error));
  return row.data.id;
}

async function contactByPhone(tenantId, phone) {
  const row = await service
    .from("contacts")
    .select("id, name")
    .eq("tenant_id", tenantId)
    .eq("phone", phone)
    .single();
  assert.equal(row.error, null, String(row.error));
  return row.data;
}

async function valuesOf(tenantId) {
  const rows = await service
    .from("custom_field_values")
    .select("field_id, record_id, value_text")
    .eq("tenant_id", tenantId);
  assert.equal(rows.error, null, String(rows.error));
  return rows.data;
}

beforeAll(() => {
  session = { ok: true, data: { userId: actor.userId, role: "client_admin", tenant: { id: "pending" } } };
});

afterAll(async () => {
  for (const tenantId of tenants) {
    await db`delete from public.audit_log where tenant_id = ${tenantId}`;
    await service.from("tenants").delete().eq("id", tenantId);
  }
  await db.close();
});

test("the type is guessed from the first rows, and the room sentence is exact", () => {
  assert.equal(guessFieldType(["1", "2.5", "-3"]).type, "number");
  assert.equal(guessFieldType(["$180", "$1,200.50"]).type, "money");
  assert.equal(guessFieldType(["2026-12-18", "2027-01-02"]).type, "date");
  assert.equal(guessFieldType(["Yes", "no"]).type, "yesno");
  const many = guessFieldType(["Small", "Medium", "Small", "Large"]);
  assert.equal(many.type, "choice");
  assert.deepEqual(many.choices, ["Small", "Medium", "Large"]);
  assert.equal(fieldRoomSentence(4, 2), "This file needs 4 new fields and you have room for 2. Pick 2 columns, or set a field aside.");
});

test("a new field is made from a column and holds the row's value", async () => {
  const tenantId = await tenant("new");
  const text = `Name,Phone,Bike size\nAna Cruz,09170000001,54 cm\nBen Cruz,09170000002,58 cm`;
  const result = await importPeopleAction(text, MAP, [
    { column: 2, mode: "new", label: "Bike size", type: "text" },
  ]);
  assert.equal(result.error, null);
  assert.equal(result.added, 2);
  assert.deepEqual(result.fieldsAdded.map((field) => field.label), ["Bike size"]);
  assert.match(result.sentence, /Added 1 new field: Bike size\./);

  const defs = await listFieldDefs(service, tenantId, "person");
  assert.equal(defs.ok, true);
  if (!defs.ok) return;
  assert.deepEqual(defs.data.active.map((field) => field.label), ["Bike size"]);
  const ana = await contactByPhone(tenantId, "09170000001");
  const values = await valuesOf(tenantId);
  assert.equal(values.length, 2);
  assert.equal(values.find((row) => row.record_id === ana.id).value_text, "54 cm");
});

test("an existing field takes the column and holds its money value", async () => {
  const tenantId = await tenant("existing");
  const added = await addField(service, tenantId, actor, {
    label: "Deposit",
    type: "money",
    choices: [],
    isRequired: false,
  });
  assert.equal(added.ok, true);
  if (!added.ok) return;
  const text = `Name,Phone,Deposit\nAna Cruz,09170000003,$180.50`;
  const result = await importPeopleAction(text, MAP, [
    { column: 2, mode: "existing", fieldId: added.data.id },
  ]);
  assert.equal(result.error, null);
  assert.equal(result.added, 1);
  assert.equal(result.fieldsAdded.length, 0);
  const ana = await contactByPhone(tenantId, "09170000003");
  const values = await valuesOf(tenantId);
  assert.equal(values.length, 1);
  assert.equal(values[0].record_id, ana.id);
  assert.equal(values[0].value_text, "18050");
});

test("a value the field cannot hold is refused with the column and value named", async () => {
  const tenantId = await tenant("badvalue");
  const added = await addField(service, tenantId, actor, {
    label: "Gears",
    type: "number",
    choices: [],
    isRequired: false,
  });
  assert.equal(added.ok, true);
  if (!added.ok) return;
  const text = `Name,Phone,Gear count\nAna Cruz,09170000004,seven`;
  const result = await importPeopleAction(text, MAP, [
    { column: 2, mode: "existing", fieldId: added.data.id },
  ]);
  assert.equal(result.error, null);
  assert.equal(result.added, 1, "the person still arrives");
  assert.equal(result.fieldsRefused.length, 1);
  assert.equal(result.fieldsRefused[0].header, "Gear count");
  assert.match(result.fieldsRefused[0].reason, /"Gear count"/);
  assert.match(result.fieldsRefused[0].reason, /"seven"/);
  assert.match(result.sentence, /"Gear count"/);
  assert.match(result.sentence, /"seven"/);
  assert.equal((await valuesOf(tenantId)).length, 0);
  assert.ok(await contactByPhone(tenantId, "09170000004"));
});

test("the 20-field limit refuses the extra new field and the people still arrive", async () => {
  const tenantId = await tenant("limit");
  for (let index = 1; index < FIELD_LIMIT; index += 1) {
    const filled = await addField(service, tenantId, actor, {
      label: `Field ${index}`,
      type: "text",
      choices: [],
      isRequired: false,
    });
    assert.equal(filled.ok, true);
  }
  const text = `Name,Phone,Field A,Field B\nAna Cruz,09170000005,one,two`;
  const fields = [
    { column: 2, mode: "new", label: "Field A", type: "text" },
    { column: 3, mode: "new", label: "Field B", type: "text" },
  ];
  const preview = await previewImportAction(text, MAP, fields);
  assert.equal(preview.error, null);
  if (preview.error !== null) return;
  assert.equal(
    preview.roomSentence,
    "This file needs 2 new fields and you have room for 1. Pick 1 column, or set a field aside.",
  );

  const result = await importPeopleAction(text, MAP, fields);
  assert.equal(result.error, null);
  assert.equal(result.added, 1, "the person still arrives");
  assert.deepEqual(result.fieldsAdded.map((field) => field.label), ["Field A"]);
  assert.equal(result.fieldsRefused.length, 1);
  assert.match(result.fieldsRefused[0].reason, /"Field B"/);
  assert.match(result.fieldsRefused[0].reason, /20 fields/);
  assert.match(result.sentence, /"Field B"/);

  const defs = await listFieldDefs(service, tenantId, "person");
  assert.equal(defs.ok, true);
  if (!defs.ok) return;
  assert.equal(defs.data.active.length, FIELD_LIMIT);
  assert.equal(defs.data.active.some((field) => field.label === "Field B"), false);
  const values = await valuesOf(tenantId);
  assert.equal(values.length, 1, "only the accepted field holds the row value");
});

test("a second import does not double the value", async () => {
  const tenantId = await tenant("twice");
  const text = `Name,Phone,Bike size\nAna Cruz,09170000006,54 cm`;
  const fields = [{ column: 2, mode: "new", label: "Bike size", type: "text" }];
  const first = await importPeopleAction(text, MAP, fields);
  assert.equal(first.error, null);
  assert.equal(first.added, 1);

  const second = await importPeopleAction(text, MAP, fields);
  assert.equal(second.error, null);
  assert.equal(second.added, 0);
  assert.equal(second.skipped, 1);
  assert.equal(second.keptExisting, 1);
  assert.match(second.sentence, /1 person already had a value and kept it\./);

  const defs = await listFieldDefs(service, tenantId, "person");
  assert.equal(defs.ok, true);
  if (!defs.ok) return;
  assert.equal(defs.data.active.length, 1, "the field is not made a second time");
  const values = await valuesOf(tenantId);
  assert.equal(values.length, 1, "the value is not doubled");
  assert.equal(values[0].value_text, "54 cm");
});

test("a skipped column adds nothing", async () => {
  const tenantId = await tenant("skip");
  const text = `Name,Phone,Secret note\nAna Cruz,09170000007,hello`;
  const result = await importPeopleAction(text, MAP, [{ column: 2, mode: "skip" }]);
  assert.equal(result.error, null);
  assert.equal(result.added, 1);
  assert.equal(result.fieldsAdded.length, 0);
  assert.equal(result.fieldsRefused.length, 0);
  const defs = await listFieldDefs(service, tenantId, "person");
  assert.equal(defs.ok, true);
  if (!defs.ok) return;
  assert.equal(defs.data.active.length, 0);
  assert.equal((await valuesOf(tenantId)).length, 0);
  assert.ok(await contactByPhone(tenantId, "09170000007"));
});

test("the summary names what was kept and what was refused", async () => {
  const tenantId = await tenant("summary");
  const anaId = await person(tenantId, "Ana Cruz", "09170000008");
  const added = await addField(service, tenantId, actor, {
    label: "Bike size",
    type: "text",
    choices: [],
    isRequired: false,
  });
  assert.equal(added.ok, true);
  if (!added.ok) return;
  const existing = await readRecordFields(service, tenantId, "person", anaId, "USD");
  assert.equal(existing.ok, true);
  if (!existing.ok) return;
  const write = await saveRecordFields(
    service,
    tenantId,
    [{ field: existing.data.fields[0], value: "54 cm" }],
    anaId,
  );
  assert.equal(write.ok, true);

  const text = `Name,Phone,Bike size,\nAna Cruz,09170000008,60 cm,x\nBen Cruz,09170000009,58 cm,y`;
  const result = await importPeopleAction(text, MAP, [
    { column: 2, mode: "existing", fieldId: added.data.id },
    { column: 3, mode: "new", label: "", type: "text" },
  ]);
  assert.equal(result.error, null);
  assert.equal(result.added, 1);
  assert.equal(result.keptExisting, 1);
  assert.match(result.sentence, /1 person already had a value and kept it\./);
  assert.match(result.sentence, /Column "Column 4" needs a field name\./);

  const values = await valuesOf(tenantId);
  assert.equal(values.find((row) => row.record_id === anaId).value_text, "54 cm", "the existing value is kept");
  const ben = await contactByPhone(tenantId, "09170000009");
  assert.equal(values.find((row) => row.record_id === ben.id).value_text, "58 cm");
});

test("a sheet with health and identity columns keeps the other column and refuses those columns", async () => {
  const tenantId = await tenant("refused");
  const text =
    "Name,Phone,Blood type,Bike size,MyKad number\n" +
    "Ana Cruz,09170000010,O+,54 cm,900101-14-5566\n" +
    "Ben Cruz,09170000011,A-,58 cm,900101-14-5567";
  const fields = [
    { column: 2, mode: "new", label: "Info", type: "text" },
    { column: 3, mode: "new", label: "Bike size", type: "text" },
    { column: 4, mode: "new", label: "MyKad number", type: "text" },
  ];
  const preview = await previewImportAction(text, MAP, fields);
  assert.equal(preview.error, null);
  if (preview.error !== null) return;
  assert.deepEqual(preview.fieldRefused, [
    "The column named Blood type was not imported. This kind of information is not kept.",
    "The column named MyKad number was not imported. This kind of information is not kept.",
  ]);

  const result = await importPeopleAction(text, MAP, fields);
  assert.equal(result.error, null);
  assert.equal(result.added, 2, "the people still arrive");
  assert.deepEqual(result.fieldsAdded.map((field) => field.label), ["Bike size"]);
  assert.deepEqual(result.fieldsRefused.map((field) => field.reason), [
    "The column named Blood type was not imported. This kind of information is not kept.",
    "The column named MyKad number was not imported. This kind of information is not kept.",
  ]);
  assert.match(
    result.sentence,
    /The column named Blood type was not imported\. This kind of information is not kept\./,
  );
  assert.match(
    result.sentence,
    /The column named MyKad number was not imported\. This kind of information is not kept\./,
  );

  const defs = await listFieldDefs(service, tenantId, "person");
  assert.equal(defs.ok, true);
  if (!defs.ok) return;
  assert.deepEqual(defs.data.active.map((field) => field.label), ["Bike size"]);
  const values = await valuesOf(tenantId);
  assert.equal(values.length, 2, "only the accepted field holds row cells");
  assert.equal(values.some((row) => row.value_text === "O+" || row.value_text === "A-"), false);
  assert.equal(values.some((row) => row.value_text.startsWith("900101")), false);
  assert.equal(values.every((row) => row.value_text === "54 cm" || row.value_text === "58 cm"), true);
});

test("a refused field in another language or spelling is refused from the same list", async () => {
  const tenantId = await tenant("language");
  const text =
    "Name,Phone,Golongan darah,No. KP,Bike size\n" +
    "Ana Cruz,09170000013,O+,900101-14-5566,54 cm";
  const result = await importPeopleAction(text, MAP, [
    { column: 2, mode: "new", label: "Golongan darah", type: "text" },
    { column: 3, mode: "new", label: "No. KP", type: "text" },
    { column: 4, mode: "new", label: "Bike size", type: "text" },
  ]);
  assert.equal(result.error, null);
  assert.equal(result.added, 1);
  assert.deepEqual(result.fieldsAdded.map((field) => field.label), ["Bike size"]);
  assert.deepEqual(result.fieldsRefused.map((field) => field.reason), [
    "The column named Golongan darah was not imported. This kind of information is not kept.",
    "The column named No. KP was not imported. This kind of information is not kept.",
  ]);
  const defs = await listFieldDefs(service, tenantId, "person");
  assert.equal(defs.ok, true);
  if (!defs.ok) return;
  assert.deepEqual(defs.data.active.map((field) => field.label), ["Bike size"]);
  assert.equal((await valuesOf(tenantId)).length, 1);
});

test("the field form and a renamed import column refuse the same kind with the same list", async () => {
  const tenantId = await tenant("form");
  const form = await addFieldAction({
    label: "Blood type",
    type: "text",
    choices: [],
    isRequired: false,
  });
  assert.equal(
    form.error,
    "The field named Blood type was not added. This kind of information is not kept.",
  );
  const otherLanguage = await addFieldAction({
    label: "Golongan darah",
    type: "text",
    choices: [],
    isRequired: false,
  });
  assert.equal(
    otherLanguage.error,
    "The field named Golongan darah was not added. This kind of information is not kept.",
  );
  let defs = await listFieldDefs(service, tenantId, "person");
  assert.equal(defs.ok, true);
  if (!defs.ok) return;
  assert.equal(defs.data.active.length, 0, "the field form created no field");

  const text = `Name,Phone,Profile info\nAna Cruz,09170000014,900101-14-5566`;
  const result = await importPeopleAction(text, MAP, [
    { column: 2, mode: "new", label: "MyKad number", type: "text" },
  ]);
  assert.equal(result.error, null);
  assert.equal(result.added, 1);
  assert.equal(result.fieldsAdded.length, 0);
  assert.deepEqual(result.fieldsRefused.map((field) => field.reason), [
    "The column named Profile info was not imported. This kind of information is not kept.",
  ]);
  defs = await listFieldDefs(service, tenantId, "person");
  assert.equal(defs.ok, true);
  if (!defs.ok) return;
  assert.equal(defs.data.active.length, 0);
  assert.equal((await valuesOf(tenantId)).length, 0);
});

test("an import is refused when a refused field already exists", async () => {
  const tenantId = await tenant("existing-refused");
  const existing = await service
    .from("custom_field_defs")
    .insert({
      tenant_id: tenantId,
      record_type: "person",
      label: "Blood type",
      type: "text",
      choices: [],
      is_required: false,
      position: 1,
      created_by: actor.userId,
    })
    .select("id")
    .single();
  assert.equal(existing.error, null, String(existing.error));
  if (existing.error) return;

  const text =
    "Name,Phone,Info,Blood type\n" +
    "Ana Cruz,09170000015,900101-14-5566,O+";
  const result = await importPeopleAction(text, MAP, [
    { column: 2, mode: "existing", fieldId: existing.data.id },
    { column: 3, mode: "new", label: "Blood type", type: "text" },
  ]);
  assert.equal(result.error, null);
  assert.equal(result.added, 1);
  assert.equal(result.fieldsAdded.length, 0);
  assert.deepEqual(result.fieldsRefused.map((field) => field.reason), [
    "The column named Info was not imported. This kind of information is not kept.",
    "The column named Blood type was not imported. This kind of information is not kept.",
  ]);
  assert.equal((await valuesOf(tenantId)).length, 0, "no cell was stored on the existing field");
});
