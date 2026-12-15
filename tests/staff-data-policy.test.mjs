/**
 * D-312 and its 15 Dec 2026 amendment, by behaviour.
 *
 * Proves, one proof per staff path: the staff export is gone; the merge
 * contact search and the mask helper are gone; the delete/merge lookup answers
 * with an id, never a person; the merge preview returns counts only; the
 * import report returns row numbers and reasons, and its duplicate check is a
 * yes/no from the database; the resend list carries the channel, the time and
 * the failure only; the resend writes a record reference, not a person's name,
 * into audit detail; the week bookings and deleted records reads return counts.
 *
 * Cannot prove: what a browser renders. These tests read the same readers the
 * staff screens call, so a screen that prints another field would still pass.
 */
import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.log("SKIP staff data policy gates: Supabase environment is not set.");
  process.exit(0);
}

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const auditCalls = [];

const adminContextModule = await import("@/lib/auth/admin-context");
mock.module("@/lib/auth/admin-context", () => ({
  ...adminContextModule,
  requireAdminContext: async () => ({
    session: {
      userId: "00000000-0000-0000-0000-000000000001",
      email: "staff-policy-admin@example.com",
      profile: { role: "praxis_admin" },
    },
    supabase: service,
  }),
}));

const credentialsModule = await import("@/lib/db/credentials");
mock.module("@/lib/db/credentials", () => ({
  ...credentialsModule,
  getTenantCredential: async () => ({ id: "qa-credential", label: "QA", value: "qa-key" }),
}));

const providersModule = await import("@/lib/providers");
mock.module("@/lib/providers", () => ({
  ...providersModule,
  sendBusinessSms: async () => ({ providerMessageId: "qa-sms-id" }),
}));

const resendModule = await import("@/lib/providers/resend");
mock.module("@/lib/providers/resend", () => ({
  ...resendModule,
  sendEmail: async () => ({ providerMessageId: "qa-email-id" }),
}));

const auditModule = await import("@/lib/db/audit");
mock.module("@/lib/db/audit", () => ({
  ...auditModule,
  recordAuditOrThrow: async (entry) => {
    auditCalls.push(entry);
  },
}));

const { findTenantCustomerByIdentity, getContactMergeInfo, previewTenantContactImport } =
  await import("@/lib/db/admin-contacts");
const { countTenantWeekVisits } = await import("@/lib/db/admin-bookings");
const { listDeletedTenantRecordCounts } = await import("@/lib/db/deleted-records");
const { listFailedMessages } = await import("@/lib/db/messages");
const { weekRange } = await import("@/lib/utils/calendar-week");
const { listFailedMessagesForAdmin, resendFailedMessage } = await import(
  "@/app/(admin)/admin/clients/actions"
);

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
let failedMessageId;

async function createTenant(label) {
  const { data, error } = await service
    .from("tenants")
    .insert({
      business_name: `Staff policy QA ${label}`,
      slug: `staff-policy-qa-${stamp}-${label}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      phone_number: `+1555${String(stamp).slice(-6)}${label === "main" ? "8" : "9"}`,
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

  const message = await service
    .from("messages")
    .insert({
      tenant_id: tenant.id,
      contact_id: contact.id,
      channel: "sms",
      direction: "outbound",
      body: BODY,
      status: "failed",
      created_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  assert.equal(message.error, null, String(message.error));
  failedMessageId = message.data.id;

  const appointment = await service.from("appointments").insert({
    tenant_id: tenant.id,
    contact_id: contact.id,
    title: TITLE,
    starts_at: inside,
    ends_at: new Date(new Date(inside).getTime() + 30 * 60_000).toISOString(),
    status: "confirmed",
    is_test: false,
  });
  assert.equal(appointment.error, null, String(appointment.error));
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

test("the staff contact search and the mask helper are gone", () => {
  assert.equal(existsSync("lib/clients/mask.ts"), false, "the mask helper is removed");
  assert.equal(
    existsSync("components/admin/clients/admin-actions/ContactPicker.tsx"),
    false,
    "the masked contact picker is removed",
  );

  const actions = readFileSync("app/(admin)/admin/clients/actions.ts", "utf8");
  assert.equal(actions.includes("searchContactsForAdmin"), false);
  assert.equal(actions.includes("searchTenantContacts"), false);

  const contacts = readFileSync("lib/db/admin-contacts.ts", "utf8");
  for (const name of ["maskName", "maskEmail", "maskPhone", "searchTenantContacts"]) {
    assert.equal(contacts.includes(name), false, `${name} must be removed`);
  }
});

test("a staff delete finds a person by an exact value and returns only an id", async () => {
  const wrong = await findTenantCustomerByIdentity(tenant.id, `nobody-${stamp}@example.com`);
  assert.equal(wrong.ok, true);
  assert.equal(wrong.data, null);

  const byEmail = await findTenantCustomerByIdentity(tenant.id, EMAIL);
  assert.equal(byEmail.ok, true);
  assert.deepEqual(Object.keys(byEmail.data), ["id"]);
  assert.equal(byEmail.data.id, contact.id);
  assertNoSecret(byEmail, "the delete lookup");

  const byPhone = await findTenantCustomerByIdentity(tenant.id, PHONE);
  assert.equal(byPhone.ok, true);
  assert.deepEqual(Object.keys(byPhone.data), ["id"]);
  assert.equal(byPhone.data.id, contact.id);
  assertNoSecret(byPhone, "the phone delete lookup");
});

test("the merge preview returns counts and nothing about the contact", async () => {
  const info = await getContactMergeInfo(tenant.id, contact.id);

  assert.equal(info.ok, true, info.ok ? "" : info.error.code);
  assert.deepEqual(Object.keys(info.data).sort(), ["appointments", "messages"]);
  assert.equal(info.data.messages, 1);
  assert.equal(info.data.appointments, 1);
  assertNoSecret(info, "the merge preview");
});

test("the import report counts rows, never echoes a field and still catches a duplicate", async () => {
  const rows = [
    ["New Person", `new.${stamp}@example.com`, `+1555${String(stamp).slice(-6)}1`],
    [NAME, EMAIL, ""],
    ["Bad Email", "not-an-email", ""],
    ["Phone Match", "", PHONE],
  ];

  const report = await previewTenantContactImport(
    tenant.id,
    ["name", "email", "phone"],
    rows,
    { name: "name", email: "email", phone: "phone" },
  );

  assert.equal(report.ok, true, report.ok ? "" : report.error.code);
  assert.equal(report.data.total, 4);
  assert.equal(report.data.ready, 1, "the new row is ready and the three matches are skipped");
  assert.equal(report.data.skipped.length, 3);
  const reasons = report.data.skipped.map((row) => row.reason);
  assert.ok(reasons.includes("Email already on another contact"), "the email match is a yes/no");
  assert.ok(reasons.includes("Phone already on another contact"), "the phone match is a yes/no");
  assert.ok(reasons.includes("Invalid email"));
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

  const adminList = await listFailedMessagesForAdmin(tenant.id);
  assert.equal(adminList.error, null, String(adminList.error));
  assert.equal(adminList.messages.length, 1);
  assert.deepEqual(Object.keys(adminList.messages[0]).sort(), [
    "channel",
    "created_at",
    "id",
    "status",
  ]);
  assertNoSecret(adminList, "the staff resend list");
});

test("a resend writes a record reference, not a person's name, into audit detail", async () => {
  auditCalls.length = 0;
  const result = await resendFailedMessage(tenant.id, failedMessageId);

  assert.equal(result.error, null, String(result.error));
  assert.deepEqual(Object.keys(result), ["error"]);
  assertNoSecret(result, "the resend result");

  const row = auditCalls.find((entry) => entry.action === "admin.message_resent");
  assert.ok(row, "the resend writes an audit row");
  assert.equal("to" in row.detail, false);
  assertNoSecret(row.detail, "the resend audit detail");
  assert.deepEqual(Object.keys(row.detail).sort(), ["channel", "contactId", "copyId"]);
  assert.equal(row.detail.contactId, contact.id);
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
