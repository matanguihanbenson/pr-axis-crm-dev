import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

/**
 * The Clients tab reads hand-marked paid invoices by paid_at, which is a
 * timestamp. An invoice marked paid today at 10:00 in Manila must appear today,
 * and one marked paid after midnight tomorrow must not.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.log("SKIP report-clients-db test: Supabase environment is not set.");
} else {
  mock.module("server-only", () => ({}));

  const { getReportClients } = await import("@/lib/db/reports");

  const service = createClient(url, serviceKey, { auth: { persistSession: false } });
  const stamp = Date.now();
  const TODAY = "2026-12-15";
  const tenants = [];
  let tenantId;
  let contactId;
  let tomorrowContactId;

  beforeAll(async () => {
    const tenant = await service
      .from("tenants")
      .insert({
        business_name: `Report clients QA ${stamp}`,
        slug: `report-clients-qa-${stamp}`,
        status: "active",
        plan: "crm_system",
        provider: "plivo",
        a2p_status: "not_required",
        timezone: "Asia/Manila",
        currency_code: "PHP",
      })
      .select("id")
      .single();
    assert.equal(tenant.error, null, String(tenant.error));
    tenantId = tenant.data.id;
    tenants.push(tenantId);

    const people = await service
      .from("contacts")
      .insert([
        { tenant_id: tenantId, name: "Paid Today", phone: `+1777${stamp % 10000000}`, source: "manual" },
        {
          tenant_id: tenantId,
          name: "Paid Tomorrow",
          phone: `+1778${stamp % 10000000}`,
          source: "manual",
        },
      ])
      .select("id, name");
    assert.equal(people.error, null, String(people.error));
    contactId = people.data.find((row) => row.name === "Paid Today").id;
    tomorrowContactId = people.data.find((row) => row.name === "Paid Tomorrow").id;

    const invoices = await service.from("customer_invoices").insert([
      {
        tenant_id: tenantId,
        contact_id: contactId,
        number: `RC-${stamp}-1`,
        issue_date: "2026-12-14",
        due_date: "2026-12-14",
        total_cents: 5000,
        currency: "PHP",
        state: "paid",
        sent_at: "2026-12-14T02:00:00Z",
        // 10:00 on 15 Dec in Manila.
        paid_at: "2026-12-15T02:00:00Z",
      },
      {
        tenant_id: tenantId,
        contact_id: tomorrowContactId,
        number: `RC-${stamp}-2`,
        issue_date: "2026-12-15",
        due_date: "2026-12-15",
        total_cents: 9000,
        currency: "PHP",
        state: "paid",
        sent_at: "2026-12-15T02:00:00Z",
        // 04:00 on 16 Dec in Manila, so it is tomorrow's money.
        paid_at: "2026-12-15T20:00:00Z",
      },
    ]);
    assert.equal(invoices.error, null, String(invoices.error));
  });

  afterAll(async () => {
    for (const id of tenants) await service.from("tenants").delete().eq("id", id);
  });

  test("an invoice marked paid today in the business zone counts today only", async () => {
    const result = await getReportClients(service, tenantId, { today: TODAY, timeZone: "Asia/Manila" });
    assert.equal(result.ok, true, result.ok ? "" : JSON.stringify(result.error));
    if (!result.ok) return;
    const data = result.data;

    const today = data.rows.find((row) => row.name === "Paid Today");
    const tomorrow = data.rows.find((row) => row.name === "Paid Tomorrow");
    assert.equal(today?.paidCents, 5000, "today's hand-marked invoice is in");
    assert.equal(tomorrow?.paidCents ?? 0, 0, "tomorrow's hand-marked invoice is out");
  });
}
