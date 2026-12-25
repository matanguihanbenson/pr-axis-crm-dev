import assert from "node:assert/strict";

/**
 * The database tests write and delete rows, so each one first checks that the
 * API client and the test pool point at the same hosted project. Both refs come
 * from the environment the test already runs under, so a project move cannot
 * leave a stale ref in the test.
 */

/** The project ref a Supabase pool URL carries in its `postgres.<ref>` user. */
export function projectRefFromDatabaseUrl(databaseUrl) {
  const user = decodeURIComponent(new URL(databaseUrl).username);
  return user.includes(".") ? user.split(".").pop() : null;
}

export function assertSameProject(apiUrl, databaseUrl) {
  const { hostname } = new URL(apiUrl);
  const apiRef = hostname.split(".")[0];
  const databaseRef = projectRefFromDatabaseUrl(databaseUrl);
  assert.ok(hostname.endsWith(".supabase.co"), `the API URL is not a Supabase project: ${hostname}`);
  assert.equal(
    apiRef,
    databaseRef,
    "the API client and the test database must point at the same Supabase project",
  );
}
