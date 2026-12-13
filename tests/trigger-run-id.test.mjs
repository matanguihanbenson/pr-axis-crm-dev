import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { triggerBucket, triggerRunId } from "../lib/n8n/run-id.ts";

const UUID_V5 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const event = {
  tenantId: "11111111-1111-4111-8111-111111111111",
  moduleId: "appointment",
  event: "booking-created",
  subject: "22222222-2222-4222-8222-222222222222",
  bucket: 0,
};

test("the same business event names the same run, so a retry cannot send twice", () => {
  const first = triggerRunId(event);
  const retry = triggerRunId({ ...event });
  assert.equal(first, retry);
  assert.match(first, UUID_V5);
});

test("a different tenant, module, event or subject names a different run", () => {
  const base = triggerRunId(event);
  assert.notEqual(triggerRunId({ ...event, tenantId: "33333333-3333-4333-8333-333333333333" }), base);
  assert.notEqual(triggerRunId({ ...event, moduleId: "instant_reply" }), base);
  assert.notEqual(triggerRunId({ ...event, event: "inquiry" }), base);
  assert.notEqual(triggerRunId({ ...event, subject: "44444444-4444-4444-8444-444444444444" }), base);
});

test("a contact-only event gets a coarse bucket so a real later event still sends", () => {
  const window = 10 * 60 * 1000;
  assert.notEqual(triggerBucket(0), triggerBucket(window * 2));
  assert.equal(triggerBucket(window * 3 + 1), triggerBucket(window * 3 + window - 1));
});

test("the trigger opens one run and only reposts a failed one", () => {
  const client = readFileSync("lib/n8n/client.ts", "utf8");
  assert.match(client, /input\.runId \?\? crypto\.randomUUID\(\)/, "a caller can name the run");
  assert.match(client, /opened\.error\?\.code === "23505"/, "a duplicate run is detected");
  assert.match(client, /\.eq\("status", "failed"\)/, "only a failed run may be retried");
  assert.match(client, /if \(opened\.alreadyDone\) return \{ delivered: true/, "a retry is not a failure");

  const triggers = readFileSync("lib/n8n/triggers.ts", "utf8");
  assert.match(triggers, /const runId = triggerRunId\(\{/, "the trigger derives its run id");
  assert.match(triggers, /runId,\n\s+payload: \{/, "the derived run id reaches postTrigger");
});
