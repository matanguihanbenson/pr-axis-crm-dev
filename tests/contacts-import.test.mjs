import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * Import people: one file read, one plan, one write. A row whose phone or email
 * matches a person of this business is skipped and named, never created again.
 * A row with no name is reported and the other rows still save.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP import gate: Supabase environment is not set.");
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
let anaA;
let session;

const sessionModule = await import("@/lib/auth/session");
mock.module("@/lib/auth/session", () => ({ ...sessionModule, getClientSession: async () => session }));
const supabaseModule = await import("@/lib/supabase/server");
mock.module("@/lib/supabase/server", () => ({ ...supabaseModule, getServerSupabase: async () => service }));

const { importPeopleAction, previewImportAction, readColumnsAction } = await import("@/app/(client)/contacts/import/actions");
const { parseCsv, readImportFile } = await import("@/lib/db/contacts-import");

const MAP = { name: 0, phone: 1, email: 2, company: -1, tags: 3 };

async function tenant(label) {
  const row = await service
    .from("tenants")
    .insert({
      business_name: `Import QA ${label} ${stamp}`,
      slug: `import-qa-${label}-${stamp}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      phone_number: `+1555${String(stamp).slice(-5)}${label === "a" ? "1" : "2"}`,
      timezone: "UTC",
      a2p_status: "not_required",
    })
    .select("id")
    .single();
  assert.equal(row.error, null, String(row.error));
  return row.data.id;
}

async function person(tenantId, name, { phone = null, email = null } = {}) {
  const row = await service
    .from("contacts")
    .insert({
      tenant_id: tenantId,
      name,
      phone,
      email,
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

async function countPeople(tenantId) {
  const rows = await service.from("contacts").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId);
  return rows.count ?? 0;
}

beforeAll(async () => {
  tenantA = await tenant("a");
  tenantB = await tenant("b");
  anaA = await person(tenantA, "Ana Cruz", { phone: "+63 917 123 4567", email: "ana.cruz@example.test" });
  await person(tenantB, "Ana Cruz of B", { phone: "+63 917 000 1111" });

  session = {
    ok: true,
    data: {
      userId: crypto.randomUUID(),
      role: "client_admin",
      tenant: { id: tenantA },
      profile: { role: "client_admin", tenant_id: tenantA },
    },
  };
});

afterAll(async () => {
  for (const tenantId of [tenantA, tenantB].filter(Boolean)) {
    await db`delete from public.audit_log where tenant_id = ${tenantId}`;
    await service.from("tenants").delete().eq("id", tenantId);
  }
  await db.close();
});

test("a row whose phone matches an existing person is skipped and the existing person is named", async () => {
  const text = `Name,Phone,Email,Tags
Ana Cruz,+63 917 123 4567,ana.cruz@example.test,friendly
Ben Cruz,+63 917 555 0001,,`;
  const before = await countPeople(tenantA);
  const result = await importPeopleAction(text, MAP);
  assert.equal(result.error, null);
  assert.equal(result.added, 1);
  assert.equal(result.skipped, 1);
  assert.equal(result.skippedRows[0].name, "Ana Cruz");
  assert.equal(result.skippedRows[0].matchName, "Ana Cruz");
  assert.equal(result.skippedRows[0].id, anaA);
  assert.equal(await countPeople(tenantA), before + 1);
});

test("the same phone written with spaces and a country code is still caught", async () => {
  const text = `Name,Phone,Email,Tags
Ana again,0917 123 4567,,`;
  const result = await importPeopleAction(text, MAP);
  assert.equal(result.error, null);
  assert.equal(result.added, 0);
  assert.equal(result.skipped, 1);
  assert.equal(result.skippedRows[0].id, anaA);
});

test("two rows in the same file with the same phone create one person", async () => {
  const text = `Name,Phone,Email,Tags
Cara One,0999 111 2222,,
Cara Two,+63 999 111 2222,,`;
  const before = await countPeople(tenantA);
  const result = await importPeopleAction(text, MAP);
  assert.equal(result.error, null);
  assert.equal(result.added, 1);
  assert.equal(result.skipped, 1);
  assert.equal(await countPeople(tenantA), before + 1);
  const rows = await service.from("contacts").select("id").eq("tenant_id", tenantA).eq("phone", "0999 111 2222");
  assert.equal(rows.data.length, 1);
});

test("a row with no name is reported and the other rows still save", async () => {
  const text = `Name,Phone,Email,Tags
,0917 777 8888,,
Dan Cruz,0917 777 9999,,`;
  const before = await countPeople(tenantA);
  const result = await importPeopleAction(text, MAP);
  assert.equal(result.error, null);
  assert.equal(result.added, 1);
  const named = await service.from("contacts").select("id, name").eq("tenant_id", tenantA).eq("phone", "0917 777 9999");
  assert.equal(named.data[0]?.name, "Dan Cruz");
  assert.equal(await countPeople(tenantA), before + 1);
});

test("a file with no name column is refused and writes nothing", async () => {
  const text = `Phone,Email,Tags
0917 111 0000,,`;
  const preview = await previewImportAction(text, { name: -1, phone: 0, email: 1, company: -1, tags: 2 });
  assert.equal(preview.error, "This file has no name column. Choose the column with the person's name.");
  const before = await countPeople(tenantA);
  const result = await importPeopleAction(text, { name: -1, phone: 0, email: 1, company: -1, tags: 2 });
  assert.equal(result.error, "This file has no name column. Choose the column with the person's name.");
  assert.equal(await countPeople(tenantA), before);
});

test("another business's matching phone does not block the row", async () => {
  const text = `Name,Phone,Email,Tags
Ana of A,+63 917 000 1111,,`;
  const result = await importPeopleAction(text, MAP);
  assert.equal(result.error, null);
  assert.equal(result.added, 1, "business B's number is free in business A");
});

test("the counts in the end sentence match the rows saved and skipped", async () => {
  const text = `Name,Phone,Email,Tags
Eve,0917 321 0001,,
Fay,0917 321 0002,,
Ana Cruz,+63 917 123 4567,,
Gus,0917 321 0003,,
Hana,0917 123 4567,,`;
  const before = await countPeople(tenantA);
  const result = await importPeopleAction(text, MAP);
  assert.equal(result.error, null);
  assert.equal(result.added, 3);
  assert.equal(result.skipped, 2);
  assert.equal(result.sentence, "Added 3 people. Skipped 2 that were already on your list.");
  assert.equal(await countPeople(tenantA), before + 3);
  assert.equal(result.skippedRows.length, 2);
});

test("the file reader reads quoted cells and refuses more than 2,000 rows with the number found", async () => {
  assert.deepEqual(parseCsv('Name,Phone\n"Cruz, Ana",0917 123 4567\n'), [
    ["Name", "Phone"],
    ["Cruz, Ana", "0917 123 4567"],
  ]);
  const tooMany = `Name,Phone\n${Array.from({ length: 2001 }, (_, i) => `Person ${i},0917 000 ${String(i).padStart(4, "0")}`).join("\n")}`;
  const read = readImportFile(tooMany);
  assert.equal(read.ok, false);
  assert.equal(read.refusal.code, "CRM_IMPORT_TOO_MANY");
  assert.equal(read.refusal.found, 2001);
});

test("a normal plan, preview and apply for one member work in one minute", async () => {
  session = { ...session, data: { ...session.data, userId: crypto.randomUUID() } };
  const text = `Name,Phone,Email,Tags\nIris Flow,0917 888 0001,,new`;

  const columns = await readColumnsAction(text);
  assert.equal(columns.error, null);
  if (columns.error !== null) return;
  assert.ok(columns.headers.includes("Name"));

  const preview = await previewImportAction(text, MAP);
  assert.equal(preview.error, null);
  if (preview.error !== null) return;
  assert.equal(preview.newPeople, 1);

  const before = await countPeople(tenantA);
  const result = await importPeopleAction(text, MAP);
  assert.equal(result.error, null);
  if (result.error !== null) return;
  assert.equal(result.added, 1);
  assert.equal(await countPeople(tenantA), before + 1);
});

test("a plan press over the per-member minute limit refuses the next import and writes nothing", async () => {
  session = { ...session, data: { ...session.data, userId: crypto.randomUUID() } };
  const planText = `Name,Phone\nHeader,0917 000 0000`;
  for (let index = 0; index < 20; index += 1) {
    const spent = await readColumnsAction(planText);
    assert.equal(spent.error, null, `plan press ${index + 1} works`);
  }

  const text = `Name,Phone,Email,Tags\nJune Limit,0917 888 0002,,new`;
  const before = await countPeople(tenantA);
  const refused = await importPeopleAction(text, MAP);
  assert.equal(refused.error, "Too many requests. Try again in a minute.");
  assert.equal(await countPeople(tenantA), before);
  const rows = await service
    .from("contacts")
    .select("id")
    .eq("tenant_id", tenantA)
    .eq("phone", "0917 888 0002");
  assert.equal(rows.data.length, 0, "the refused import writes no contact");

  session = { ...session, data: { ...session.data, userId: crypto.randomUUID() } };
  const other = await readColumnsAction(planText);
  assert.equal(other.error, null, "another member keeps their own budget");
});
