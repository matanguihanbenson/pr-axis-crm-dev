import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));

/**
 * MU9: a setup step is done from its saved effect, never from a form that was
 * opened. A new tenant starts at 0 of 4, the time zone and the signup address
 * move it to 2 of 4, and a queued test message does not count until it is sent.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.log("SKIP setup checklist test: Supabase environment is not set.");
} else {
  const { getSetupChecklist } = await import("@/lib/db/setup");

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const stamp = Date.now();
  let tenantId;

  async function readTenant() {
    const { data, error } = await service
      .from("tenants")
      .select("*")
      .eq("id", tenantId)
      .single();
    assert.equal(error, null, String(error));
    return data;
  }

  beforeAll(async () => {
    const created = await service
      .from("tenants")
      .insert({
        business_name: `Setup QA ${stamp}`,
        slug: `setup-qa-${stamp}`,
        status: "active",
        plan: "crm_system",
        provider: "plivo",
        a2p_status: "not_required",
        timezone: null,
        contact_email: null,
      })
      .select("id")
      .single();
    assert.equal(created.error, null, String(created.error));
    tenantId = created.data.id;
  });

  afterAll(async () => {
    if (!tenantId) return;
    await service.from("messages").delete().eq("tenant_id", tenantId);
    await service.from("tenants").delete().eq("id", tenantId);
  });

  test("a step is not done without its real effect", async () => {
    const empty = await getSetupChecklist(service, await readTenant());
    assert.equal(empty.ok, true, String(empty.error));
    assert.equal(empty.ok && empty.data.done, 0);
    assert.equal(
      empty.ok && empty.data.sentence,
      "Setup is 0 of 4 done. Next: choose your country and time zone.",
    );

    await service
      .from("tenants")
      .update({ timezone: "Asia/Manila", contact_email: `owner-${stamp}@example.com` })
      .eq("id", tenantId);

    const two = await getSetupChecklist(service, await readTenant());
    assert.equal(two.ok, true, String(two.error));
    assert.equal(two.ok && two.data.done, 2);
    assert.equal(
      two.ok && two.data.sentence,
      "Setup is 2 of 4 done. Next: send yourself a test message.",
    );
    assert.equal(two.ok && two.data.steps.map((step) => step.title).join("|"), [
      "Your country and time zone",
      "The address customers answer",
      "Your first test message",
      "What happens to a new lead",
    ].join("|"));

    // A queued test message is not a sent one.
    const queued = await service
      .from("messages")
      .insert({
        tenant_id: tenantId,
        direction: "outbound",
        channel: "email",
        body: "Test",
        subject: "Test",
        status: "queued",
        is_test: true,
      })
      .select("id")
      .single();
    assert.equal(queued.error, null, String(queued.error));

    const still = await getSetupChecklist(service, await readTenant());
    assert.equal(still.ok, true, String(still.error));
    assert.equal(still.ok && still.data.steps[2].done, false);
    assert.equal(still.ok && still.data.done, 2);

    await service.from("messages").update({ status: "sent" }).eq("id", queued.data.id);

    const sent = await getSetupChecklist(service, await readTenant());
    assert.equal(sent.ok, true, String(sent.error));
    assert.equal(sent.ok && sent.data.steps[2].done, true);
    assert.equal(
      sent.ok && sent.data.sentence,
      "Setup is 3 of 4 done. Next: choose what happens to a new lead.",
    );
  });
}
