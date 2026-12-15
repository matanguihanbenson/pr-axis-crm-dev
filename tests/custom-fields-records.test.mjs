import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * Custom fields on deals and companies: the same field definitions and values
 * as a person, scoped to one business, refused for health and identity names,
 * and hidden without deleting saved values when set aside.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP custom fields records gate: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const db = connectDatabase(databaseUrl);
const stamp = Date.now();
const now = new Date().toISOString();

const actor = { userId: crypto.randomUUID(), role: "client_admin" };
const tenantIds = [];
let session;

const sessionModule = await import("@/lib/auth/session");
mock.module("@/lib/auth/session", () => ({ ...sessionModule, getClientSession: async () => session }));
const supabaseModule = await import("@/lib/supabase/server");
mock.module("@/lib/supabase/server", () => ({ ...supabaseModule, getServerSupabase: async () => service }));

const {
  addField,
  checkWrites,
  listFieldDefs,
  readFieldValuesForRecords,
  readRecordFields,
  restoreField,
  retireField,
  saveRecordFields,
} = await import("@/lib/db/custom-fields");
const { addFieldAction } = await import("@/app/(client)/settings/fields/actions");
const { updateOpportunityAction } = await import("@/app/(client)/pipeline/actions");
const { updateCompanyAction } = await import("@/app/(client)/companies/actions");

let tenantA;
let tenantB;
let companyA1;
let companyA2;
let companyB1;
let personA;
let personB;
let dealA1;
let dealA2;
let dealB1;
let pipelineA;
let stageA;

function actAs(tenantId) {
  session = {
    ok: true,
    data: {
      userId: actor.userId,
      role: "client_admin",
      tenant: { id: tenantId, timezone: "UTC", currency_code: "USD" },
      profile: { role: "client_admin", tenant_id: tenantId },
    },
  };
}

async function makeTenant(label) {
  const suffix = crypto.randomUUID().slice(0, 8);
  const row = await service
    .from("tenants")
    .insert({
      business_name: `Fields records QA ${label} ${stamp}`,
      slug: `fields-records-${label}-${stamp}-${suffix}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      phone_number: `+1555${String(Math.floor(Math.random() * 9000000) + 1000000)}`,
      timezone: "UTC",
      currency_code: "USD",
      a2p_status: "not_required",
    })
    .select("id")
    .single();
  assert.equal(row.error, null, String(row.error));
  tenantIds.push(row.data.id);
  return row.data.id;
}

async function makeCompany(tenantId, name) {
  const row = await service.from("companies").insert({ tenant_id: tenantId, name }).select("id").single();
  assert.equal(row.error, null, String(row.error));
  return row.data.id;
}

async function makePerson(tenantId, name) {
  const row = await service
    .from("contacts")
    .insert({
      tenant_id: tenantId,
      name,
      phone: `+1668${String(Math.floor(Math.random() * 9000000) + 1000000)}`,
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

async function makeDeal(tenantId, pipelineId, stageId, contactId, title) {
  const row = await service
    .from("opportunities")
    .insert({
      tenant_id: tenantId,
      pipeline_id: pipelineId,
      stage_id: stageId,
      contact_id: contactId,
      title,
      next_action: "Follow up",
    })
    .select("id")
    .single();
  assert.equal(row.error, null, String(row.error));
  return row.data.id;
}

beforeAll(async () => {
  tenantA = await makeTenant("a");
  tenantB = await makeTenant("b");
  companyA1 = await makeCompany(tenantA, `Studio A ${stamp}`);
  companyA2 = await makeCompany(tenantA, `Studio A2 ${stamp}`);
  companyB1 = await makeCompany(tenantB, `Studio B ${stamp}`);
  personA = await makePerson(tenantA, `Deal Person A ${stamp}`);
  personB = await makePerson(tenantB, `Deal Person B ${stamp}`);

  const pipeline = await service
    .from("pipelines")
    .select("id")
    .eq("tenant_id", tenantA)
    .eq("is_default", true)
    .single();
  assert.equal(pipeline.error, null, String(pipeline.error));
  pipelineA = pipeline.data.id;
  const stage = await service
    .from("pipeline_stages")
    .select("id")
    .eq("pipeline_id", pipelineA)
    .order("position")
    .limit(1)
    .single();
  assert.equal(stage.error, null, String(stage.error));
  stageA = stage.data.id;

  const pipelineB = await service
    .from("pipelines")
    .select("id")
    .eq("tenant_id", tenantB)
    .eq("is_default", true)
    .single();
  assert.equal(pipelineB.error, null, String(pipelineB.error));
  const stageB = await service
    .from("pipeline_stages")
    .select("id")
    .eq("pipeline_id", pipelineB.data.id)
    .order("position")
    .limit(1)
    .single();
  assert.equal(stageB.error, null, String(stageB.error));

  dealA1 = await makeDeal(tenantA, pipelineA, stageA, personA, `Deal A1 ${stamp}`);
  dealA2 = await makeDeal(tenantA, pipelineA, stageA, personA, `Deal A2 ${stamp}`);
  dealB1 = await makeDeal(tenantB, pipelineB.data.id, stageB.data.id, personB, `Deal B ${stamp}`);
  actAs(tenantA);
});

afterAll(async () => {
  for (const tenantId of tenantIds) {
    await db`delete from public.audit_log where tenant_id = ${tenantId}`;
    await service.from("tenants").delete().eq("id", tenantId);
  }
  await db.close();
});

let dealFieldId;
let companyFieldId;

test("a deal field saves and reads back on that deal and no other", async () => {
  const added = await addField(service, tenantA, actor, {
    label: "Platform",
    type: "text",
    choices: [],
    isRequired: false,
    recordType: "deal",
  });
  assert.equal(added.ok, true, JSON.stringify(added));
  if (!added.ok) return;
  dealFieldId = added.data.id;

  actAs(tenantA);
  const saved = await updateOpportunityAction({
    id: dealA1,
    fields: { [dealFieldId]: "Shopify" },
  });
  assert.equal(saved.error, null, JSON.stringify(saved));

  const readA1 = await readRecordFields(service, tenantA, "deal", dealA1, "USD");
  assert.equal(readA1.ok, true, JSON.stringify(readA1));
  if (readA1.ok) {
    assert.equal(readA1.data.fields.find((field) => field.id === dealFieldId)?.value, "Shopify");
  }
  const readA2 = await readRecordFields(service, tenantA, "deal", dealA2, "USD");
  assert.equal(readA2.ok, true);
  if (readA2.ok) {
    assert.equal(readA2.data.fields.find((field) => field.id === dealFieldId)?.value, null);
  }

  const page = readFileSync("app/(client)/pipeline/[id]/page.tsx", "utf8");
  assert.match(page, /readRecordFields\([\s\S]*"deal"/);
  const board = readFileSync("app/(client)/pipeline/page.tsx", "utf8");
  assert.match(board, /listFieldDefs\(supabase, tenantId, "deal"\)/);
  const dialog = readFileSync("components/client/OpportunityDialog.tsx", "utf8");
  assert.match(dialog, /<FieldInputs/);
});

test("a company field saves and reads back on that company and no other", async () => {
  const added = await addField(service, tenantA, actor, {
    label: "Channels",
    type: "text",
    choices: [],
    isRequired: false,
    recordType: "company",
  });
  assert.equal(added.ok, true, JSON.stringify(added));
  if (!added.ok) return;
  companyFieldId = added.data.id;

  actAs(tenantA);
  const saved = await updateCompanyAction(companyA1, {
    name: `Studio A ${stamp}`,
    phone: "",
    email: "",
    website: "",
    fields: { [companyFieldId]: "Instagram, TikTok" },
  });
  assert.equal(saved.error, null, JSON.stringify(saved));

  const readA1 = await readRecordFields(service, tenantA, "company", companyA1, "USD");
  assert.equal(readA1.ok, true, JSON.stringify(readA1));
  if (readA1.ok) {
    assert.equal(
      readA1.data.fields.find((field) => field.id === companyFieldId)?.value,
      "Instagram, TikTok",
    );
  }
  const readA2 = await readRecordFields(service, tenantA, "company", companyA2, "USD");
  assert.equal(readA2.ok, true);
  if (readA2.ok) {
    assert.equal(readA2.data.fields.find((field) => field.id === companyFieldId)?.value, null);
  }

  const page = readFileSync("app/(client)/companies/[id]/page.tsx", "utf8");
  assert.match(page, /readRecordFields\(supabase, tenant\.id, "company"/);
  const list = readFileSync("app/(client)/companies/page.tsx", "utf8");
  assert.match(list, /listFieldDefs\(supabase, tenant\.id, "company"\)/);
  const form = readFileSync("components/client/CompanyEditDialog.tsx", "utf8");
  assert.match(form, /<FieldInputs/);
  const editor = readFileSync("components/client/fields/FieldsEditor.tsx", "utf8");
  assert.match(editor, /Field goes on/);
  assert.match(editor, /FIELD_RECORDS/);
  const settings = readFileSync("app/(client)/settings/fields/page.tsx", "utf8");
  assert.match(settings, /listFieldDefs\(supabase, tenant\.id, "deal"\)/);
  assert.match(settings, /listFieldDefs\(supabase, tenant\.id, "company"\)/);
});

test("one business cannot see another's fields or values", async () => {
  const otherDeal = await addField(service, tenantB, actor, {
    label: "Platform",
    type: "text",
    choices: [],
    isRequired: false,
    recordType: "deal",
  });
  assert.equal(otherDeal.ok, true, JSON.stringify(otherDeal));
  if (!otherDeal.ok) return;
  const otherCompany = await addField(service, tenantB, actor, {
    label: "Posting days",
    type: "text",
    choices: [],
    isRequired: false,
    recordType: "company",
  });
  assert.equal(otherCompany.ok, true, JSON.stringify(otherCompany));
  if (!otherCompany.ok) return;

  const mineDeal = await listFieldDefs(service, tenantA, "deal");
  assert.equal(mineDeal.ok, true);
  if (mineDeal.ok) {
    assert.equal(mineDeal.data.active.some((field) => field.id === otherDeal.data.id), false);
  }
  const mineCompany = await listFieldDefs(service, tenantA, "company");
  assert.equal(mineCompany.ok, true);
  if (mineCompany.ok) {
    assert.equal(mineCompany.data.active.some((field) => field.id === otherCompany.data.id), false);
  }

  const crossDeal = await readRecordFields(service, tenantB, "deal", dealA1, "USD");
  assert.equal(crossDeal.ok, true);
  if (crossDeal.ok) {
    assert.equal(crossDeal.data.fields.some((field) => field.id === dealFieldId), false);
    assert.equal(crossDeal.data.fields.some((field) => field.value === "Shopify"), false);
  }
  const crossCompany = await readRecordFields(service, tenantB, "company", companyA1, "USD");
  assert.equal(crossCompany.ok, true);
  if (crossCompany.ok) {
    assert.equal(crossCompany.data.fields.some((field) => field.id === companyFieldId), false);
    assert.equal(crossCompany.data.fields.some((field) => field.value === "Instagram, TikTok"), false);
  }

  const crossValues = await readFieldValuesForRecords(
    service,
    tenantB,
    [dealFieldId, companyFieldId],
    [dealA1, companyA1],
  );
  assert.equal(crossValues.ok, true);
  if (crossValues.ok) assert.deepEqual(crossValues.data, {});

  actAs(tenantB);
  const hijack = await updateCompanyAction(companyA1, {
    name: "Hijacked",
    phone: "",
    email: "",
    website: "",
    fields: { [otherCompany.data.id]: "Leak" },
  });
  assert.ok(hijack.error, "another business cannot save on this company");
  actAs(tenantA);

  const unchanged = await readRecordFields(service, tenantA, "company", companyA1, "USD");
  assert.equal(unchanged.ok, true);
  if (unchanged.ok) {
    assert.equal(
      unchanged.data.fields.find((field) => field.id === companyFieldId)?.value,
      "Instagram, TikTok",
    );
  }
});

test("a refused health-style name writes nothing for a deal or company field", async () => {
  actAs(tenantA);
  const before = await db`select count(*)::int as n from public.custom_field_defs where tenant_id = ${tenantA}`;
  const dealRefused = await addFieldAction({
    label: "Blood type",
    type: "text",
    choices: [],
    isRequired: false,
    recordType: "deal",
  });
  assert.equal(
    dealRefused.error,
    "The field named Blood type was not added. This kind of information is not kept.",
  );
  const companyRefused = await addFieldAction({
    label: "NRIC number",
    type: "text",
    choices: [],
    isRequired: false,
    recordType: "company",
  });
  assert.equal(
    companyRefused.error,
    "The field named NRIC number was not added. This kind of information is not kept.",
  );

  const after = await db`select count(*)::int as n from public.custom_field_defs where tenant_id = ${tenantA}`;
  assert.equal(after[0].n, before[0].n, "no field row was written");
  const rows = await db`
    select count(*)::int as n from public.custom_field_defs
    where tenant_id = ${tenantA} and lower(label) in ('blood type', 'nric number')
  `;
  assert.equal(rows[0].n, 0);
});

test("a field set aside leaves the screen but keeps its saved values", async () => {
  const retiredDeal = await retireField(service, tenantA, actor, dealFieldId);
  assert.equal(retiredDeal.ok, true, JSON.stringify(retiredDeal));
  const hiddenDeal = await readRecordFields(service, tenantA, "deal", dealA1, "USD");
  assert.equal(hiddenDeal.ok, true);
  if (hiddenDeal.ok) {
    assert.equal(hiddenDeal.data.fields.some((field) => field.id === dealFieldId), false);
  }
  const keptDeal = await service
    .from("custom_field_values")
    .select("value_text")
    .eq("tenant_id", tenantA)
    .eq("field_id", dealFieldId)
    .eq("record_id", dealA1)
    .single();
  assert.equal(keptDeal.error, null, String(keptDeal.error));
  assert.equal(keptDeal.data.value_text, "Shopify");

  const retiredCompany = await retireField(service, tenantA, actor, companyFieldId);
  assert.equal(retiredCompany.ok, true, JSON.stringify(retiredCompany));
  const hiddenCompany = await readRecordFields(service, tenantA, "company", companyA1, "USD");
  assert.equal(hiddenCompany.ok, true);
  if (hiddenCompany.ok) {
    assert.equal(hiddenCompany.data.fields.some((field) => field.id === companyFieldId), false);
  }
  const keptCompany = await service
    .from("custom_field_values")
    .select("value_text")
    .eq("tenant_id", tenantA)
    .eq("field_id", companyFieldId)
    .eq("record_id", companyA1)
    .single();
  assert.equal(keptCompany.error, null, String(keptCompany.error));
  assert.equal(keptCompany.data.value_text, "Instagram, TikTok");

  const restored = await restoreField(service, tenantA, actor, dealFieldId);
  assert.equal(restored.ok, true);
  const back = await readRecordFields(service, tenantA, "deal", dealA1, "USD");
  assert.equal(back.ok, true);
  if (back.ok) {
    assert.equal(back.data.fields.find((field) => field.id === dealFieldId)?.value, "Shopify");
  }
});
