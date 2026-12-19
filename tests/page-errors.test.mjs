import { afterAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));

/**
 * The page failure rules.
 *
 * A page never claims a notification it did not send. A read failure is not an
 * automation. A page says the error was logged only when the health event write
 * succeeded. A client gets a short reference and no technical detail. The admin
 * gets the same words, the code and the reference. The automation words stay in
 * the workflow log.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

const { AppError, ERROR_CATALOG, pageReference, userMessage } = await import("@/lib/errors");
const { adminFailureDetail, failureEvidence, PAGE_ERROR_TITLE, PANEL_ERROR_TITLE } = await import(
  "@/lib/errors/copy"
);
const { query } = await import("@/lib/db/result");
const { listLeads } = await import("@/lib/db/leads");
const { logHealthEvent } = await import("@/lib/errors/log");
const { logPageFailure } = await import("@/lib/errors/page");

const service =
  url && serviceKey
    ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
    : null;

const written = [];

afterAll(async () => {
  if (!service) return;
  for (const id of written) await service.from("health_events").delete().eq("id", id);
});

// The Automations page is a real client screen, so its own errors may name it.
const IN_APP_AUTOMATION_CODES = new Set([
  "CRM_AUTOMATION_SAVE_FAILED",
  "CRM_AUTOMATION_NOT_FOUND",
  "CRM_AUTOMATION_RUN_FAILED",
]);

test("no client error text claims a notification or a workflow automation", () => {
  for (const [code, definition] of Object.entries(ERROR_CATALOG)) {
    if (!definition.messageUser || IN_APP_AUTOMATION_CODES.has(code)) continue;
    assert.doesNotMatch(
      definition.messageUser,
      /notified|we are fixing|automation/i,
      `${code} makes a claim the app cannot keep`,
    );
  }
  assert.equal(
    userMessage("CRM_WORKFLOW_FAILED"),
    "That action did not complete. Try it again.",
  );
});

test("a failed read is a data failure, not an automation", async () => {
  const failed = await query(async () => ({ data: null, error: { message: "boom" } }));
  assert.equal(failed.ok, false);
  assert.equal(failed.ok ? "" : failed.error.code, "CRM_DATA_FAILED");
  assert.equal(userMessage("CRM_DATA_FAILED"), "That did not go through. Try again.");

  // The sibling read still answers, so a page can render around the failure.
  const broken = {
    from() {
      throw new Error("boom");
    },
  };
  const panel = await listLeads(broken, randomUUID(), {
    tab: "open",
    today: "2026-12-10",
    limit: 50,
    offset: 0,
  });
  assert.equal(panel.ok, false);
  assert.equal(panel.ok ? "" : panel.error.code, "CRM_DATA_FAILED");
});

test("a page failure writes one row and names a six character reference", async () => {
  if (!service) {
    console.log("SKIP page failure log test: Supabase service key is not set.");
    return;
  }
  const failure = await logPageFailure(new AppError("CRM_PAGE_LOAD_FAILED", {
    detail: { thrown: "forced page failure" },
  }));
  assert.equal(failure.logged, true, "the health event was written");
  assert.match(failure.reference ?? "", /^[0-9A-F]{6}$/);

  const { data, error } = await service
    .from("health_events")
    .select("id, code")
    .eq("code", "CRM_PAGE_LOAD_FAILED")
    .is("resolved_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  assert.equal(error, null, String(error));
  assert.ok(data, "the row exists");
  if (data) {
    written.push(data.id);
    assert.equal(pageReference(data.id), failure.reference);
    assert.notEqual(data.id, failure.reference, "the full id stays in the log");
  }

  const again = await logPageFailure(new AppError("CRM_PAGE_LOAD_FAILED"));
  assert.equal(again.reference, failure.reference, "one open row keeps one reference");
});

test("the page says the error was logged only when the write succeeded", async () => {
  const logged = failureEvidence({ reference: "A1B2C3", logged: true });
  assert.equal(logged, "Reference A1B2C3. The error was logged.");

  const notLogged = failureEvidence({ reference: "A1B2C3", logged: false });
  assert.doesNotMatch(notLogged, /was logged/);
  assert.match(notLogged, /Reference A1B2C3\./);

  const none = failureEvidence({ reference: null, logged: false });
  assert.doesNotMatch(none, /logged|Reference/);

  assert.equal(await logHealthEvent(null, new AppError("CRM_PAGE_LOAD_FAILED")), null);
});

test("the page words are the two plain sentences", () => {
  assert.equal(PAGE_ERROR_TITLE, "This page did not load.");
  assert.equal(PANEL_ERROR_TITLE, "This part of the page did not load.");
});

test("the client copy carries a short reference and no technical detail", () => {
  const reference = pageReference(randomUUID());
  assert.match(reference, /^[0-9A-F]{6}$/);

  const copy = `${PAGE_ERROR_TITLE} ${PANEL_ERROR_TITLE} ${failureEvidence({
    reference,
    logged: true,
  })}`;
  assert.doesNotMatch(copy, /relation|column|schema|postgres|CRM_/i);
});

test("the admin sees the code, the reference and the thrown message", () => {
  const detail = adminFailureDetail("CRM_PAGE_LOAD_FAILED", "relation leads does not exist", "d1g3st");
  assert.match(detail, /CRM_PAGE_LOAD_FAILED/);
  assert.match(detail, /digest d1g3st/);
  assert.match(detail, /relation leads/);

  // The automation words belong to the workflow log and its notification only.
  assert.match(ERROR_CATALOG.CRM_WORKFLOW_FAILED.messageAdmin, /workflow/);
  assert.doesNotMatch(ERROR_CATALOG.CRM_WORKFLOW_FAILED.messageUser ?? "", /workflow|automation/i);
});
