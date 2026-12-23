import { afterAll, beforeAll, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * Two payments on one invoice, two edits of one deal or two forms from one
 * contact are separate events. The queue key carries the activity row, so only
 * the same row twice is a duplicate.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP webhook-occurrence test: Supabase environment is not set.");
} else {
  const service = createClient(url, serviceKey, { auth: { persistSession: false } });
  const db = connectDatabase(databaseUrl);
  const stamp = Date.now();
  const tenants = [];
  let tenantId;
  let endpointId;
  const recordId = crypto.randomUUID();

  async function enqueue(event, record, occurrence) {
    const { data, error } = await service.rpc("enqueue_tenant_webhook_event", {
      p_tenant: tenantId,
      p_event: event,
      p_record: record,
      p_payload: { event },
      p_occurrence: occurrence,
    });
    assert.equal(error, null, String(error));
    return Number(data);
  }

  beforeAll(async () => {
    await db.unsafe(
      readFileSync("supabase/migrations/20261223220000_webhook_event_occurrence.sql", "utf8"),
    );
    const tenant = await service
      .from("tenants")
      .insert({
        business_name: `Webhook occurrence QA ${stamp}`,
        slug: `webhook-occurrence-qa-${stamp}`,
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

    const endpoint = await service
      .from("tenant_webhook_endpoints")
      .insert({
        tenant_id: tenantId,
        name: "QA hook",
        url: "https://example.com/hook",
        secret: "qa-secret-value-16",
        events: ["payment.recorded"],
      })
      .select("id")
      .single();
    assert.equal(endpoint.error, null, String(endpoint.error));
    endpointId = endpoint.data.id;
  });

  afterAll(async () => {
    for (const id of tenants) await service.from("tenants").delete().eq("id", id);
    await db.close();
  });

  async function keys() {
    const { data, error } = await service
      .from("tenant_webhook_deliveries")
      .select("event_key")
      .eq("endpoint_id", endpointId);
    assert.equal(error, null, String(error));
    return data.map((row) => row.event_key);
  }

  test("two occurrences on one record make two rows, and a true repeat makes none", async () => {
    const first = crypto.randomUUID();
    const second = crypto.randomUUID();

    assert.equal(await enqueue("payment.recorded", recordId, first), 1);
    assert.equal(await enqueue("payment.recorded", recordId, second), 1);
    assert.equal(await enqueue("payment.recorded", recordId, first), 0, "the same row is a duplicate");

    const written = await keys();
    assert.equal(written.length, 2, "both part payments are queued");
    assert.equal(written.filter((key) => key.includes(recordId)).length, 2);
    assert.equal(written.some((key) => key.includes(first)), true);
    assert.equal(written.some((key) => key.includes(second)), true);
  });
}
