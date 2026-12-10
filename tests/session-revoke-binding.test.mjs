import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";
import { createClient } from "@supabase/supabase-js";

/**
 * SEC-004. A session revoke is bound to the member it belongs to: a session id
 * from another user is left alone and the call reports zero rows.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP session revoke gates: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));

const db = connectDatabase(databaseUrl);
const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const stamp = Date.now();
const users = [];

async function makeUser(label) {
  const { data, error } = await service.auth.admin.createUser({
    email: `revoke-binding-${stamp}-${label}@example.com`,
    password: `Revoke-${stamp}`,
    email_confirm: true,
  });
  assert.equal(error, null, String(error));
  users.push(data.user.id);
  return data.user.id;
}

async function addSession(userId, id) {
  await db`insert into auth.sessions (id, user_id, created_at, updated_at)
    values (${id}::uuid, ${userId}::uuid, now(), now())`;
}

async function sessionExists(id) {
  const rows = await db`select id from auth.sessions where id = ${id}::uuid`;
  return rows.length === 1;
}

beforeAll(async () => {
  const migration = readFileSync(
    "supabase/migrations/20261210000300_revoke_session_by_user.sql",
    "utf8",
  );
  await db.unsafe(migration);
  await db.unsafe(migration);
});

afterAll(async () => {
  for (const userId of users) await service.auth.admin.deleteUser(userId);
  await db.close();
});

test("a session id that belongs to another member is not revoked", async () => {
  const userA = await makeUser("a");
  const userB = await makeUser("b");
  const sessionA = crypto.randomUUID();
  const sessionB = crypto.randomUUID();
  await addSession(userA, sessionA);
  await addSession(userB, sessionB);

  const wrong = await db`select public.revoke_user_session(${userA}::uuid, ${sessionB}::uuid) as removed`;
  assert.equal(wrong[0].removed, 0, "the pair does not match, so nothing is deleted");
  assert.equal(await sessionExists(sessionB), true, "the other member stays signed in");
  assert.equal(await sessionExists(sessionA), true);

  const right = await db`select public.revoke_user_session(${userB}::uuid, ${sessionB}::uuid) as removed`;
  assert.equal(right[0].removed, 1, "the bound member's own session is revoked");
  assert.equal(await sessionExists(sessionB), false);
  assert.equal(await sessionExists(sessionA), true);
});
