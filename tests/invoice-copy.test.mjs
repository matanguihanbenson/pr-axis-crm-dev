import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { databaseUrlFromEnv, connectDatabase } from "./support/database.mjs";

mock.module("server-only", () => ({}));

const { INVOICE_COPY, invoiceCopyDates } = await import("@/lib/invoice-copy");

test("the copy is issued today and keeps the due day gap", () => {
  assert.deepEqual(invoiceCopyDates("2026-12-29", "2026-11-03", "2026-11-17"), {
    issueDate: "2026-12-29",
    dueDate: "2027-01-12",
  });
  assert.deepEqual(invoiceCopyDates("2026-12-29", "2026-12-20", "2026-12-20"), {
    issueDate: "2026-12-29",
    dueDate: "2026-12-29",
  });
  assert.equal(INVOICE_COPY.press, "Make a copy");
  assert.equal(INVOICE_COPY.toast, "The copy is ready as a new draft.");
  assert.equal(INVOICE_COPY.failed, "It did not save.");
});

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const databaseUrl = databaseUrlFromEnv();

if (url && anonKey && databaseUrl) {
  const { copyCustomerInvoice, getCustomerInvoice } = await import("@/lib/db/customer-invoices");
  const sql = connectDatabase(databaseUrl);
  const TENANT = "e25c6adb-27bc-4096-8a74-1926e361f30a";

  test("a paid invoice copies into a fresh draft and the source stays as it was", async () => {
    const auth = createClient(url, anonKey, { auth: { persistSession: false } });
    const signIn = await auth.auth.signInWithPassword({
      email: "client.test@pr-axis.dev",
      password: "PrAxis-Client-2026",
    });
    assert.equal(signIn.error, null, "the test owner signs in");

    const contact = await sql.unsafe(
      "select id from contacts where tenant_id=$1 and deleted_at is null order by created_at limit 1",
      [TENANT],
    );
    assert.ok(contact[0]?.id, "the test business has a customer");
    const sourceId = randomUUID();
    const number = `INV-T${Date.now().toString().slice(-6)}`;
    await sql.unsafe(
      "insert into customer_invoices (id, tenant_id, number, contact_id, issue_date, due_date, currency, note, state, total_cents) values ($1,$2,$3,$4,'2026-11-03','2026-11-17','PHP',$5,'draft',0)",
      [sourceId, TENANT, number, contact[0].id, "Two lines and a note"],
    );
    await sql.unsafe(
      "insert into customer_invoice_lines (tenant_id, invoice_id, description, quantity, unit_price_cents, amount_cents, position) values ($1,$2,'Design',2,50000,100000,0), ($1,$2,'Hosting',1,25000,25000,1)",
      [TENANT, sourceId],
    );
    await sql.unsafe("update customer_invoices set total_cents=125000 where id=$1", [sourceId]);
    await sql.unsafe("update customer_invoices set state='paid', paid_at=now() where id=$1", [sourceId]);

    // The copy takes the next number from the shared counter, so the test
    // starts it above every number this business already uses and puts the
    // earlier value back afterwards.
    const counterBefore = await sql.unsafe(
      "select last_number from customer_invoice_counters where tenant_id=$1",
      [TENANT],
    );
    await sql.unsafe(
      "insert into customer_invoice_counters (tenant_id, last_number) values ($1, (select coalesce(max(substring(number from 5)::int), 0) from customer_invoices where tenant_id=$1 and number ~ '^INV-[0-9]+$')) on conflict (tenant_id) do update set last_number = (select coalesce(max(substring(number from 5)::int), 0) from customer_invoices where tenant_id=$1 and number ~ '^INV-[0-9]+$')",
      [TENANT],
    );

    let copyId = null;
    try {
      const today = "2026-12-29";
      const dates = invoiceCopyDates(today, "2026-11-03", "2026-11-17");
      const made = await copyCustomerInvoice(auth, TENANT, sourceId, dates);
      assert.equal(made.ok, true, made.ok ? "" : made.error.message);
      copyId = made.data.id;
      assert.notEqual(copyId, sourceId);
      assert.notEqual(made.data.number, number);

      const copy = await getCustomerInvoice(auth, TENANT, copyId, today);
      assert.equal(copy.ok, true);
      const draft = copy.data;
      assert.equal(draft.state, "draft");
      assert.equal(draft.number, made.data.number);
      assert.equal(draft.issueDate, today);
      assert.equal(draft.dueDate, "2027-01-12");
      assert.equal(draft.contactId, contact[0].id);
      assert.equal(draft.currency, "PHP");
      assert.equal(draft.note, "Two lines and a note");
      assert.equal(draft.totalCents, 125000);
      assert.deepEqual(
        draft.lines.map((line) => [line.description, line.quantity, line.unitPriceCents, line.amountCents]),
        [
          ["Design", 2, 50000, 100000],
          ["Hosting", 1, 25000, 25000],
        ],
      );
      assert.equal(draft.paidAt, null);
      assert.equal(draft.sentAt, null);
      assert.equal(draft.voidedAt, null);
      assert.equal(draft.payments.length, 0);

      const columns = await sql.unsafe(
        "select quote_id, scheduled_send_at, token from customer_invoices where id=$1",
        [copyId],
      );
      assert.equal(columns[0].quote_id, null);
      assert.equal(columns[0].scheduled_send_at, null);

      const repeat = await sql.unsafe(
        "select count(*)::int n from customer_invoice_repeats where source_invoice_id=$1",
        [copyId],
      );
      assert.equal(repeat[0].n, 0);
      const reminder = await sql.unsafe(
        "select count(*)::int n from customer_invoice_reminders where invoice_id=$1",
        [copyId],
      );
      assert.equal(reminder[0].n, 0);

      const original = await getCustomerInvoice(auth, TENANT, sourceId, today);
      assert.equal(original.ok, true);
      assert.equal(original.data.state, "paid");
      assert.equal(original.data.number, number);
      assert.equal(original.data.issueDate, "2026-11-03");
      assert.equal(original.data.dueDate, "2026-11-17");
      assert.equal(original.data.lines.length, 2);
    } finally {
      // The delete guard keeps a sent or paid invoice from being removed in the
      // app; this test's own rows are removed here, with the guard off.
      await sql.unsafe("alter table customer_invoices disable trigger customer_invoices_guard_delete");
      try {
        if (copyId) await sql.unsafe("delete from customer_invoices where id=$1", [copyId]);
        await sql.unsafe("delete from customer_invoices where id=$1", [sourceId]);
      } finally {
        await sql.unsafe("alter table customer_invoices enable trigger customer_invoices_guard_delete");
      }
      if (counterBefore[0]) {
        await sql.unsafe("update customer_invoice_counters set last_number=$1 where tenant_id=$2", [
          counterBefore[0].last_number,
          TENANT,
        ]);
      }
    }
  });
} else {
  console.log("SKIP invoice copy database test: Supabase environment is not set.");
}
