import test from "node:test";
import assert from "node:assert/strict";

process.env.NODE_ENV = "production";

const {
  SESSION_MAX_AGE_SECONDS,
  sessionCookieOptions,
  sessionIdFromAccessToken,
} = await import("../lib/auth/session-claims.ts");

function accessToken(payload) {
  return ["header", Buffer.from(JSON.stringify(payload)).toString("base64url"), "signature"].join(
    ".",
  );
}

test("the session cookie lasts twelve hours and carries the server-only flags", () => {
  const options = sessionCookieOptions();
  assert.equal(SESSION_MAX_AGE_SECONDS, 12 * 60 * 60);
  assert.equal(options.maxAge, SESSION_MAX_AGE_SECONDS);
  assert.equal(options.httpOnly, true);
  assert.equal(options.secure, true);
  assert.equal(options.sameSite, "lax");
  assert.equal(options.path, "/");
  assert.ok(options.maxAge < 400 * 24 * 60 * 60, "far shorter than the 400 day default");
});

test("a token names the session it was issued from", () => {
  assert.equal(
    sessionIdFromAccessToken(accessToken({ session_id: "11111111-1111-4111-8111-111111111111" })),
    "11111111-1111-4111-8111-111111111111",
  );
});

test("a token with no usable session claim is refused", () => {
  assert.equal(sessionIdFromAccessToken(accessToken({ sub: "user" })), null);
  assert.equal(sessionIdFromAccessToken(accessToken({ session_id: 42 })), null);
  assert.equal(sessionIdFromAccessToken("not-a-token"), null);
  assert.equal(sessionIdFromAccessToken("a.@@@.c"), null);
  assert.equal(sessionIdFromAccessToken(""), null);
  assert.equal(sessionIdFromAccessToken(null), null);
});
