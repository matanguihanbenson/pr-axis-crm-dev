import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { isSessionFreePath, sessionIsChecked, SESSION_FREE_PATHS } = await import(
  "../lib/auth/public-paths.ts"
);

test("the six session-free doors skip the auth check", () => {
  for (const path of ["/login", "/i", "/q", "/manage", "/booking", "/client-preview"]) {
    assert.ok(SESSION_FREE_PATHS.includes(path), `${path} is on the list`);
    assert.equal(isSessionFreePath(path), true, `${path} needs no session`);
  }
});

test("a token or slug below a public door stays public", () => {
  for (const path of [
    "/i/abc123",
    "/q/abc123",
    "/manage/abc123",
    "/booking/northline",
    "/client-preview/northline",
    "/login/reset",
  ]) {
    assert.equal(isSessionFreePath(path), true, path);
  }
});

test("a near miss is not public", () => {
  for (const path of [
    "/loginfoo",
    "/bookings",
    "/managex",
    "/client-previewer",
    "/dashboard",
    "/contacts",
    "/settings/emails",
    "/admin/system/modules",
  ]) {
    assert.equal(isSessionFreePath(path), false, path);
  }
});

test("every other page keeps its revoked-session check", () => {
  assert.equal(sessionIsChecked("/dashboard"), true);
  assert.equal(sessionIsChecked("/accounts/1"), true);
  assert.equal(sessionIsChecked("/login"), false);
});

test("the proxy asks for claims once and still runs the session check", () => {
  const source = readFileSync(new URL("../proxy.ts", import.meta.url), "utf8");
  assert.equal(
    (source.match(/await supabase\.auth\.getClaims\(\)/g) ?? []).length,
    1,
    "one auth call, not two",
  );
  assert.ok(!source.includes("supabase.auth.getUser()"), "the second Auth call is gone");
  assert.ok(!source.includes("supabase.auth.getSession()"), "the second Auth call is gone");
  assert.ok(source.includes("isSessionActive(userId, sessionId)"), "the session check stays");
  assert.ok(
    source.indexOf("isSessionFreePath(pathname)") < source.indexOf("isSessionActive(userId, sessionId)"),
    "public pages leave before the Auth call",
  );
});
