import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * Function surface gate. A visitor's key (anon) must reach no function in the
 * public schema. The allowlist is empty: the booking page reads the
 * public_tenants view and writes through a server route with the service role.
 *
 * Read-only. It can run against production with DATABASE_URL set.
 *
 * Run: npm run test:function-surface
 */

const ALLOWLIST = [];

const sql = connectDatabase(databaseUrlFromEnv());

const rows = await sql`
  select p.proname,
         pg_get_function_identity_arguments(p.oid) as args,
         has_function_privilege('anon', p.oid, 'execute') as can_call
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prokind = 'f'
  order by p.proname
`;

const signature = (row) => `${row.proname}(${row.args})`;
const present = new Map(rows.map((row) => [signature(row), row]));
const callable = rows.filter((row) => row.can_call).map(signature);
const allowed = new Set(ALLOWLIST);
const failures = [];

for (const sig of callable) {
  if (!allowed.has(sig)) {
    failures.push(`NEW ${sig}: a visitor can call it, and it is not allowlisted`);
  } else {
    console.log(`PASS ${sig}: allowlisted`);
  }
}

for (const sig of ALLOWLIST) {
  const row = present.get(sig);
  if (!row) {
    failures.push(`GONE ${sig}: allowlisted, but it is not in the database`);
  } else if (!row.can_call) {
    failures.push(`CLOSED ${sig}: allowlisted, but a visitor can no longer call it`);
  }
}

console.log(
  `function surface: ${rows.length} public function(s), ${callable.length} a visitor can call, ${ALLOWLIST.length} allowlisted.`,
);
for (const failure of failures) console.log(failure);
console.log(failures.length === 0 ? "RESULT PASS" : `RESULT FAIL (${failures.length})`);
process.exit(failures.length === 0 ? 0 : 1);
