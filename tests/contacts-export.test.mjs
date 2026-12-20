import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";
import { parseCsv } from "../lib/utils/csv.ts";

/**
 * The contacts CSV: one plain heading row, RFC 4180 escaping, the business slug
 * in the file name, the signed-in business only, and the owner-only gate with
 * the plan ceiling that stops a file past the row limit.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP contacts export: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));
// The assignee list is read through the signed-in session in the app; the
// service role used here has no execute grant, so the names are a plain read.
mock.module("@/lib/db/follow-up", () => ({
  followUpAssignees: async () => ({ ok: true, data: [] }),
}));

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const db = connectDatabase(databaseUrl);
const stamp = Date.now();

let tenantA;
let tenantB;
let companyA;

const {
  CONTACT_EXPORT_HEADERS,
  contactCsvChunks,
  contactCsvRow,
  contactExportFilename,
} = await import("@/lib/db/contacts-export");

async function tenant(label) {
  const row = await service
    .from("tenants")
    .insert({
      business_name: `Contacts Export ${label} ${stamp}`,
      slug: `contacts-export-${label}-${stamp}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      a2p_status: "not_required",
      timezone: "UTC",
    })
    .select("id")
    .single();
  assert.equal(row.error, null, String(row.error));
  return row.data.id;
}

async function person(tenantId, fields) {
  const row = await service
    .from("contacts")
    .insert({
      tenant_id: tenantId,
      lifecycle: "won",
      source: "manual",
      tags: [],
      booked: false,
      no_show: false,
      job_done: false,
      review_left: false,
      replied: false,
      created_at: "2026-12-01T10:00:00.000Z",
      won_at: "2026-12-01T10:00:00.000Z",
      ...fields,
    })
    .select("id")
    .single();
  assert.equal(row.error, null, String(row.error));
  return row.data.id;
}

async function csv(tenantId, filters = {}) {
  let text = "";
  for await (const chunk of contactCsvChunks(service, { id: tenantId, timezone: "UTC" }, filters)) {
    text += chunk;
  }
  return text;
}

beforeAll(async () => {
  tenantA = await tenant("a");
  tenantB = await tenant("b");
  const company = await service
    .from("companies")
    .insert({ tenant_id: tenantA, name: `,Alpha "Co" ${stamp}` })
    .select("id")
    .single();
  assert.equal(company.error, null, String(company.error));
  companyA = company.data.id;

  await person(tenantA, {
    name: `Doe, "Jo" ${stamp}`,
    email: `jo-${stamp}@example.com`,
    phone: "+15550003001",
    company_id: companyA,
    tags: ["vip"],
  });
  await person(tenantA, {
    name: `Plain Person ${stamp}`,
    company_id: companyA,
    tags: ["other"],
    created_at: "2026-12-02T10:00:00.000Z",
  });
  await person(tenantA, {
    name: `Archived Person ${stamp}`,
    archived_at: "2026-12-03T10:00:00.000Z",
  });
  await person(tenantA, {
    name: `Deleted Person ${stamp}`,
    deleted_at: "2026-12-03T10:00:00.000Z",
  });
  await person(tenantA, {
    name: `Lead Only ${stamp}`,
    lifecycle: "lead",
    won_at: null,
  });
  await person(tenantB, { name: `Other Business ${stamp}` });
});

afterAll(async () => {
  for (const tenantId of [tenantA, tenantB].filter(Boolean)) {
    await service.from("tenants").delete().eq("id", tenantId);
  }
  await db.close();
});

test("the file has one plain heading row in the agreed columns", async () => {
  const rows = parseCsv((await csv(tenantA)).slice(1));
  assert.deepEqual(rows[0], [...CONTACT_EXPORT_HEADERS]);
  assert.deepEqual(rows[0], [
    "Name",
    "Business",
    "Email",
    "Phone",
    "Source",
    "Status",
    "Owner",
    "Created date",
  ]);
  assert.equal(rows.length, 3, "two contacts, one heading row");
  const plain = rows.slice(1).find((row) => row[0] === `Plain Person ${stamp}`);
  assert.deepEqual(plain.slice(4), ["Added by hand", "Won", "", "2026-12-02"]);
});

test("a comma and a quote stay inside one escaped cell", async () => {
  const rows = parseCsv((await csv(tenantA)).slice(1));
  const escaped = rows.find((row) => row[0] === `Doe, "Jo" ${stamp}`);
  assert.ok(escaped, "the quoted name comes back as one cell");
  assert.equal(escaped[1], `,Alpha "Co" ${stamp}`);
  assert.equal(escaped.length, CONTACT_EXPORT_HEADERS.length, "a comma never adds a cell");
  assert.equal(contactCsvRow({
    name: 'Doe, "Jo"',
    email: null,
    phone: null,
    source: "manual",
    lifecycle: "won",
    created_at: "2026-12-01T10:00:00.000Z",
  }, { company: 'A, "B"', owner: 'O, "P"', timeZone: "UTC" }), '"Doe, ""Jo""","A, ""B""",,,Added by hand,Won,"O, ""P""",2026-12-01\r\n');
});

test("the file name carries the business slug and the day", () => {
  assert.equal(
    contactExportFilename("northline-plumbing", "2026-12-21"),
    "contacts-northline-plumbing-2026-12-21.csv",
  );
});

test("only this business's live contacts are in the file", async () => {
  const rows = parseCsv((await csv(tenantA)).slice(1));
  const names = rows.slice(1).map((row) => row[0]);
  assert.deepEqual(names.toSorted(), [`Doe, "Jo" ${stamp}`, `Plain Person ${stamp}`].toSorted());
  for (const hidden of ["Archived Person", "Deleted Person", "Lead Only", "Other Business"]) {
    assert.equal(names.some((name) => name.includes(hidden)), false, `${hidden} stays out`);
  }

  const other = parseCsv((await csv(tenantB)).slice(1));
  assert.deepEqual(other.slice(1).map((row) => row[0]), [`Other Business ${stamp}`]);

  const searched = parseCsv((await csv(tenantA, { search: "Plain" })).slice(1));
  assert.deepEqual(searched.slice(1).map((row) => row[0]), [`Plain Person ${stamp}`]);
  const tagged = parseCsv((await csv(tenantA, { tag: "other" })).slice(1));
  assert.deepEqual(tagged.slice(1).map((row) => row[0]), [`Plain Person ${stamp}`]);
});

test("the route streams the file and refuses staff and a list past the plan limit", () => {
  const route = readFileSync("app/(client)/contacts/export/route.ts", "utf8");
  for (const required of [
    "getClientSession",
    "can(session.data.role, \"data.export\")",
    "\"Only the owner can export contacts.\"",
    "requireFeatureEnabled",
    "ReadableStream",
    "contactCsvChunks",
    "effectiveLimit(state.data, \"contacts\")",
    "contactExportFilename(tenant.slug",
    "text/csv; charset=utf-8",
    "cache-control\": \"private, no-store",
  ]) {
    assert.ok(route.includes(required), `the route must include ${required}`);
  }
  assert.match(route, /CONTACT_EXPORT_PAGE/);

  const page = readFileSync("app/(client)/contacts/page.tsx", "utf8");
  assert.match(page, /canExport=\{can\(role, "data\.export"\)\}/);

  const browser = readFileSync("components/client/ContactsBrowser.tsx", "utf8");
  assert.match(browser, /\{canExport \? \(\n\s+<ContactCsvButton/);
  assert.equal(browser.includes('kind="contacts"'), false, "the old contacts export button is gone");

  const button = readFileSync("components/client/contacts/ContactCsvButton.tsx", "utf8");
  assert.match(button, /Export as CSV/);
  assert.match(button, /contactsCsvBuilding/);
  assert.match(button, /fetch\(`\/contacts\/export\?/);

  const listExport = readFileSync("lib/db/list-export.ts", "utf8");
  assert.equal(listExport.includes("readContactsExport"), false, "one contacts CSV writer in the app");
});
