import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

function section(source, start, end) {
  const from = source.indexOf(start);
  assert.notEqual(from, -1, `${start} must exist`);
  const to = end ? source.indexOf(end, from) : source.length;
  assert.notEqual(to, -1, `${end} must exist after ${start}`);
  return source.slice(from, to);
}

test("the proxy refuses a revoked cookie before the page runs", () => {
  const proxy = readFileSync("proxy.ts", "utf8");
  assert.match(proxy, /const sessionId = typeof claims\?\.session_id === "string"/);
  const afterUser = section(proxy, "if (userId) {", "// The cookie refresh rebuilds the response");
  assert.match(afterUser, /await isSessionActive\(userId, sessionId\)/);
  assert.match(afterUser, /signedOut\.cookies\.delete\(cookie\.name\)/);
});

test("a server action and an API route cannot skip the revocation check", () => {
  const session = readFileSync("lib/auth/session.ts", "utf8");

  const client = section(session, "async function loadClientSession", "export const getClientSession");
  assert.match(client, /sessionIsRevoked\(supabase\)/, "the client loader checks the row");

  const business = section(session, "export async function getBusinessChoice", "export type AdminSession");
  assert.match(business, /sessionIsRevoked\(supabase\)/, "the business choice checks the row");

  const admin = section(session, "async function loadAdminSession", "export const getAdminSession");
  assert.match(admin, /sessionIsRevoked\(supabase\)/, "the admin loader checks the row");

  assert.match(
    session,
    /return !\(await isSessionActive\(session\.user\.id, sessionId\)\)/,
    "the helper asks the database, not the cookie",
  );
});

test("the cookie life is clamped on every write, not set once", () => {
  for (const path of ["lib/supabase/server.ts", "proxy.ts"]) {
    const source = readFileSync(path, "utf8");
    assert.match(source, /cookieOptions: sessionCookieOptions\(\)/, `${path} shares the flags`);
    assert.match(
      source,
      /maxAge === 0 \? 0 : SESSION_MAX_AGE_SECONDS/,
      `${path} clamps the supabase default life`,
    );
  }
});
