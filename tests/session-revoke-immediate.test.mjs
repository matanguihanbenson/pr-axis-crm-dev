import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * SEC-101. A revoked session fails on the next request, because the session id
 * in the token no longer matches a stored session for that member. The same
 * check cannot be satisfied with another member's session id.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !anonKey || !serviceKey || !databaseUrl) {
  console.log("SKIP session revoke gates: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));
const { isSessionActive, sessionIdFromAccessToken } = await import(
  "@/lib/auth/session-security"
);

const db = connectDatabase(databaseUrl);
const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const anon = createClient(url, anonKey, { auth: { persistSession: false } });
const stamp = Date.now();
const users = [];

async function makeUser(label) {
  const { data, error } = await service.auth.admin.createUser({
    email: `session-live-${stamp}-${label}@example.com`,
    password: `Live-${stamp}-${label}`,
    email_confirm: true,
  });
  assert.equal(error, null, String(error));
  users.push(data.user.id);
  return { id: data.user.id, email: `session-live-${stamp}-${label}@example.com`, password: `Live-${stamp}-${label}` };
}

async function signIn(user) {
  const client = createClient(url, anonKey, { auth: { persistSession: false } });
  const { data, error } = await client.auth.signInWithPassword({
    email: user.email,
    password: user.password,
  });
  assert.equal(error, null, String(error));
  return data.session;
}

beforeAll(async () => {
  for (const file of [
    "supabase/migrations/20261210000300_revoke_session_by_user.sql",
    "supabase/migrations/20261210000800_session_is_active.sql",
  ]) {
    const migration = readFileSync(file, "utf8");
    await db.unsafe(migration);
    await db.unsafe(migration);
  }
});

afterAll(async () => {
  for (const userId of users) await service.auth.admin.deleteUser(userId);
  await db.close();
});

test("a revoked session is refused on the next request", async () => {
  const user = await makeUser("revoke");
  const session = await signIn(user);
  const sessionId = sessionIdFromAccessToken(session.access_token);
  assert.ok(sessionId, "the access token must name its session");

  assert.equal(await isSessionActive(user.id, sessionId), true);

  const revoked = await service.rpc("revoke_user_session", {
    p_user_id: user.id,
    p_session_id: sessionId,
  });
  assert.equal(revoked.error, null, String(revoked.error));
  assert.equal(revoked.data, 1, "the member's own session is removed");

  assert.equal(await isSessionActive(user.id, sessionId), false, "the next request is refused");
});

test("a member cannot keep another member's session alive", async () => {
  const userA = await makeUser("a");
  const userB = await makeUser("b");
  const sessionA = await signIn(userA);
  const sessionB = await signIn(userB);
  const idA = sessionIdFromAccessToken(sessionA.access_token);
  const idB = sessionIdFromAccessToken(sessionB.access_token);

  assert.equal(await isSessionActive(userA.id, idB), false, "the pair must match");
  assert.equal(await isSessionActive(userB.id, idB), true, "the owner still passes");
  assert.equal(await isSessionActive(userA.id, idA), true);
  assert.equal(await isSessionActive(userB.id, idA), false);

  const cross = await service.rpc("revoke_user_session", {
    p_user_id: userA.id,
    p_session_id: idB,
  });
  assert.equal(cross.error, null, String(cross.error));
  assert.equal(cross.data, 0, "one member cannot revoke another member");
  assert.equal(await isSessionActive(userB.id, idB), true);
});
