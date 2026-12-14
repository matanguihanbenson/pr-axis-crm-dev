/**
 * D-312 and `agents/reports/staff-data-policy.md`, by behaviour.
 *
 * Proves: the staff export is gone; a staff delete answers with an id, never a
 * person; the merge preview, the import report, the resend list, the week
 * bookings and the deleted records carry no name, email, phone, note text,
 * message body or appointment title.
 *
 * Cannot prove: what a browser renders. These tests read the same readers the
 * staff screens call, so a screen that prints another field would still pass.
 */
import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.log("SKIP staff data policy gates: Supabase environment is not set.");
  process.exit(0);
}

const { findTenantCustomerByIdentity, getContactMergeInfo, previewTenantContactImport } =
  await import("@/lib/db/admin-contacts");
const { countTenantWeekVisits } = await import("@/lib/db/admin-bookings");
const { listDeletedTenantRecordCounts } = await import("@/lib/db/deleted-records");
const { listFailedMessages } = await import("@/lib/db/messages");
const { weekRange } = await import("@/lib/utils/calendar-week");

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const stamp = Date.now();
const tenants = [];

const NAME = "Jordan Secretname";
const EMAIL = `jordan.secret.${stamp}@example.com`;
const PHONE = `+1555${String(stamp).slice(-6)}7`;
const BODY = "SECRET MESSAGE BODY";
const NOTE = "SECRET NOTE TEXT";
const TITLE = "SECRET APPOINTMENT TITLE";

function assertNoSecret(payload, where) {
  const text = JSON.stringify(payload);
  for (const value of [NAME, EMAIL, PHONE, BODY, NOTE, TITLE]) {
    assert.equal(text.includes(value), false, `${where} must not carry ${value}`);
  }
}

let tenant;
let contact;

async function createTenant(label) {
  const { data, error } = await service
    .from("tenants")
    .insert({
      business_name: `Staff policy QA ${label}`,
      slug: `staff-policy-qa-${stamp}-${label}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      timezone: "UTC",
      a2p_status: "not_required",
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  tenants.push(data.id);
  return data;
}

beforeAll(async () => {
  tenant = await createTenant("main");

  const { data, error } = await service
    .from("contacts")
    .insert({ tenant_id: tenant.id, name: NAME, email: EMAIL, phone: PHONE, source: "manual" })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  contact = data;

  const week = weekRange();
  const inside = new Date(new Date(week.from).getTime() + 24 * 60 * 60_000).toISOString();

  const writes = [
    service.from("messages").insert({
      tenant_id: tenant.id,
      contact_id: contact.id,
      channel: "sms",
      direction: "outbound",
      body: BODY,
      status: "failed",
      created_at: new Date().toISOString(),
    }),
    service.from("appointments").insert({
      tenant_id: tenant.id,
      contact_id: contact.id,
      title: TITLE,
      starts_at: inside,
      ends_at: new Date(new Date(inside).getTime() + 30 * 60_000).toISOString(),
      status: "confirmed",
      is_test: false,
    }),
  ];

  for (const write of writes) {
    const { error: writeError } = await write;
    assert.equal(writeError, null, String(writeError));
  }
});

afterAll(async () => {
  if (tenants.length > 0) await service.from("tenants").delete().in("id", tenants);
});

test("the staff export is gone and the panel says why", () => {
  const actions = readFileSync("app/(admin)/admin/clients/actions.ts", "utf8");
  assert.equal(actions.includes("prepareTenantExport"), false);
  assert.equal(actions.includes("prepareCustomerExport"), false);

  for (const path of [
    "app/(admin)/admin/clients/[tenantId]/export/tenant/route.ts",
    "app/(admin)/admin/clients/[tenantId]/export/customer/route.ts",
  ]) {
    assert.equal(existsSync(path), false, `${path} must not exist`);
  }

  const payment = readFileSync(
    "components/admin/clients/admin-actions/DataGroup.tsx",
    "utf8",
  );
  assert.ok(payment.includes("Staff cannot download a client"));
  assert.ok(
    payment.includes(
      "a client who wants it asks on a support call and gets it from their own account.",
    ),
  );
});

test("a staff delete finds a person by an exact value and returns only an id", async () => {
  const wrong = await findTenantCustomerByIdentity(tenant.id, `nobody-${stamp}@example.com`);
  assert.equal(wrong.ok, true);
  assert.equal(wrong.data, null);

  const found = await findTenantCustomerByIdentity(tenant.id, EMAIL);
  assert.equal(found.ok, true);
  assert.deepEqual(Object.keys(found.data), ["id"]);
  assertNoSecret(found, "the delete lookup");
});

test("the merge preview masks the name, the email and the phone and keeps the counts", async () => {
  const info = await getContactMergeInfo(tenant.id, contact.id);

  assert.equal(info.ok, true, info.ok ? "" : info.error.code);
  assert.ok(info.data.contact.name.includes("\u2022"), "the name is masked");
  assert.ok(String(info.data.contact.phone).includes("\u2022"), "the phone is masked");
  assert.equal(info.data.messages, 1);
  assert.equal(info.data.appointments, 1);
  assertNoSecret(info, "the merge preview");
});

test("the import report counts rows and never echoes a field", async () => {
  const rows = [
    [NAME, EMAIL, PHONE],
    ["", "not-an-email", ""],
    ["Second Secretname", EMAIL, ""],
  ];

  const report = await previewTenantContactImport(
    tenant.id,
    ["name", "email", "phone"],
    rows,
    { name: "name", email: "email", phone: "phone" },
  );

  assert.equal(report.ok, true, report.ok ? "" : report.error.code);
  assert.equal(report.data.total, 3);
  assert.ok(report.data.skipped.length >= 2, "the bad rows are refused by number");
  for (const row of report.data.skipped) {
    assert.deepEqual(Object.keys(row).sort(), ["reason", "row"]);
  }
  assertNoSecret(report, "the import report");
});

test("the resend list carries the channel, the time and the failure, not the message", async () => {
  const list = await listFailedMessages(service, tenant.id);

  assert.equal(list.ok, true, list.ok ? "" : list.error.code);
  assert.equal(list.data.length, 1);
  assert.deepEqual(Object.keys(list.data[0]).sort(), ["channel", "created_at", "id", "status"]);
  assert.equal(list.data[0].status, "failed");
  assertNoSecret(list, "the resend list");
});

test("the week bookings read returns counts, never a title or a customer", async () => {
  const week = weekRange();
  const visits = await countTenantWeekVisits(tenant.id, { from: week.from, to: week.to });

  assert.equal(visits.ok, true, visits.ok ? "" : visits.error.code);
  assert.equal(visits.data.total, 1);
  assert.equal(visits.data.byStatus.confirmed, 1);
  assert.deepEqual(Object.keys(visits.data).sort(), ["byStatus", "total"]);
  assertNoSecret(visits, "the week bookings read");
});

test("the deleted records read returns counts, never a name or a note body", async () => {
  const { error } = await service
    .from("contacts")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", contact.id);
  assert.equal(error, null, String(error));

  const counts = await listDeletedTenantRecordCounts(tenant.id);

  assert.equal(counts.ok, true, counts.ok ? "" : counts.error.code);
  assert.equal(counts.data.byType.contact, 1);
  assert.equal(counts.data.byType.note, 0);
  assert.deepEqual(Object.keys(counts.data).sort(), ["byType", "total"]);
  assertNoSecret(counts, "the deleted records read");
});
