import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { databaseUrlFromEnv, connectDatabase } from "./support/database.mjs";

mock.module("server-only", () => ({}));

const {
  buildCalendarFeed,
  calendarEntries,
  calendarFeedPath,
  escapeCalendarText,
  isCalendarSecret,
} = await import("@/lib/calendar-feed");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

const NOW = new Date("2026-12-29T08:00:00.000Z");

test("a sent invoice, an unpaid bill, an open task and a follow up each make one entry", () => {
  const entries = calendarEntries({
    invoices: [
      { id: "i1", number: "INV-1042", state: "sent", dueDate: "2027-01-05", contactName: "Ana Studio" },
      { id: "i2", number: "INV-1043", state: "paid", dueDate: "2027-01-05", contactName: "Ana Studio" },
      { id: "i3", number: "INV-1044", state: "draft", dueDate: "2027-01-06", contactName: "Ana Studio" },
    ],
    bills: [{ id: "b1", day: "2027-01-05", note: "Rent", paidTo: "Landlord" }],
    tasks: [{ id: "t1", title: "Call Ana about the draft", dueDate: "2027-01-03" }],
    followUps: [{ id: "f1", title: "Send the revised quote", actionDue: "2027-01-04" }],
  });
  assert.deepEqual(
    entries.map((entry) => entry.title),
    [
      "Call Ana about the draft",
      "Send the revised quote",
      "Invoice 1042 for Ana Studio is due",
      "Rent is due",
    ],
  );
});

test("the file is a normal calendar with all day entries and escaped text", () => {
  const file = buildCalendarFeed(
    calendarEntries({
      invoices: [
        { id: "i1", number: "INV-1042", state: "sent", dueDate: "2027-01-05", contactName: "Ana, Studio" },
      ],
      bills: [],
      tasks: [],
      followUps: [],
    }),
    { name: "Ana Studio", now: NOW },
  );
  assert.ok(file.startsWith("BEGIN:VCALENDAR\r\n"));
  assert.ok(file.endsWith("END:VCALENDAR\r\n"));
  assert.ok(file.includes("DTSTART;VALUE=DATE:20270105\r\n"));
  assert.ok(file.includes("DTEND;VALUE=DATE:20270106\r\n"));
  assert.ok(file.includes("SUMMARY:Invoice 1042 for Ana\\, Studio is due\r\n"));
  assert.ok(file.includes("UID:invoice-i1@pr-axis\r\n"));
  assert.ok(!file.includes("\n\n"));
});

test("an address is a long secret with the calendar file name", () => {
  const secret = "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcd";
  assert.ok(isCalendarSecret(secret));
  assert.ok(!isCalendarSecret("short"));
  assert.equal(calendarFeedPath(secret), `/api/calendar/${secret}.ics`);
  assert.equal(escapeCalendarText("a;b,c\\d\ne"), "a\\;b\\,c\\\\d\\ne");
});

let live = { ready: false, tenantId: null, contactId: null, invoiceId: null };

if (url && serviceKey && databaseUrl) {
  const sql = connectDatabase(databaseUrl);
  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

  beforeAll(async () => {
    const tenant = await sql.unsafe(
      "insert into tenants (slug, business_name) values ($1, $2) returning id",
      [`calendar-feed-test-${randomUUID().slice(0, 8)}`, "Calendar Feed Test"],
    );
    live.tenantId = tenant[0].id;
    const contact = await sql.unsafe(
      "insert into contacts (tenant_id, name) values ($1, $2) returning id",
      [live.tenantId, "Ana Studio"],
    );
    live.contactId = contact[0].id;
    const invoice = await sql.unsafe(
      "insert into customer_invoices (tenant_id, number, contact_id, issue_date, due_date, state) values ($1, 'INV-1042', $2, '2026-12-20', '2027-01-05', 'sent') returning id",
      [live.tenantId, live.contactId],
    );
    live.invoiceId = invoice[0].id;
    live.ready = true;
    live.admin = admin;
    live.sql = sql;
  });

  afterAll(async () => {
    if (live.tenantId) await sql.unsafe("delete from tenants where id = $1", [live.tenantId]);
    await sql.end();
  });

  test("the file lists a due invoice and drops it once paid", async () => {
    const { readCalendarFeedEntries } = await import("@/lib/db/calendar-feed");
    const before = await readCalendarFeedEntries(admin, live.tenantId);
    assert.equal(before.ok, true);
    const listed = before.data.find((entry) => entry.uid === `invoice-${live.invoiceId}`);
    assert.ok(listed, "the sent invoice is in the feed");
    assert.equal(listed.title, "Invoice 1042 for Ana Studio is due");
    assert.equal(listed.date, "2027-01-05");

    const file = buildCalendarFeed(before.data, { name: "Calendar Feed Test", now: NOW });
    assert.ok(file.includes("SUMMARY:Invoice 1042 for Ana Studio is due"));

    await sql.unsafe("update customer_invoices set state = 'paid', paid_at = now() where id = $1", [
      live.invoiceId,
    ]);
    const after = await readCalendarFeedEntries(admin, live.tenantId);
    assert.equal(after.ok, true);
    assert.equal(
      after.data.some((entry) => entry.uid === `invoice-${live.invoiceId}`),
      false,
      "a paid invoice leaves the feed",
    );
  });
} else {
  console.log("SKIP calendar feed database test: Supabase environment is not set.");
}
