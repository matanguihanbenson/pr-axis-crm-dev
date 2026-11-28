import { createClient } from "@supabase/supabase-js";

/**
 * Tenant isolation test, spec section 4.2 and QA gate 3.
 *
 * Creates nothing. It signs in with two existing dev test accounts, then tries
 * to read, update and delete the other tenant's contact. Passes only when every
 * attempt returns no rows or an error.
 *
 * Required in .env.local:
 *   NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY
 *   TEST_TENANT_A_EMAIL, TEST_TENANT_A_PASSWORD
 *   TEST_TENANT_B_EMAIL, TEST_TENANT_B_PASSWORD
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const accounts = [
  {
    label: "tenant A",
    email: process.env.TEST_TENANT_A_EMAIL,
    password: process.env.TEST_TENANT_A_PASSWORD,
  },
  {
    label: "tenant B",
    email: process.env.TEST_TENANT_B_EMAIL,
    password: process.env.TEST_TENANT_B_PASSWORD,
  },
];

if (!url || !anonKey) {
  console.log("SKIP tenant isolation test: Supabase environment variables are not set.");
  process.exit(0);
}

if (accounts.some((account) => !account.email || !account.password)) {
  console.log("SKIP tenant isolation test: run with the two test accounts created in dev.");
  process.exit(0);
}

const clients = accounts.map((account) => {
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return { account, client };
});

let failures = 0;
function check(name, passed, detail = "") {
  console.log(`${passed ? "PASS" : "FAIL"} ${name}${detail ? `: ${detail}` : ""}`);
  if (!passed) failures += 1;
}

for (const { account, client } of clients) {
  const { error } = await client.auth.signInWithPassword({
    email: account.email,
    password: account.password,
  });
  check(`sign in as ${account.label}`, !error, error?.message);
}

const [{ client: clientA }, { client: clientB }] = clients;

const { data: contactB, error: readError } = await clientB
  .from("contacts")
  .select("id, tenant_id, name")
  .limit(1)
  .maybeSingle();

check("tenant B has a contact to test against", Boolean(contactB), readError?.message ?? "");
if (!contactB) {
  console.log("SKIP remaining checks: insert one contact for tenant B in dev, then rerun.");
  process.exit(failures > 0 ? 1 : 0);
}

const { data: leaked, error: leakError } = await clientA
  .from("contacts")
  .select("id")
  .eq("id", contactB.id);

check(
  "tenant A cannot select tenant B's contact",
  (leaked?.length ?? 0) === 0,
  leakError?.message ?? `rows returned: ${leaked?.length ?? 0}`,
);

const { data: dashboardLeak, error: dashboardError } = await clientA
  .from("contacts")
  .select("id")
  .eq("tenant_id", contactB.tenant_id);

check(
  "tenant A cannot list tenant B's contacts by tenant id",
  (dashboardLeak?.length ?? 0) === 0,
  dashboardError?.message ?? `rows returned: ${dashboardLeak?.length ?? 0}`,
);

const { data: updated, error: updateError } = await clientA
  .from("contacts")
  .update({ name: "Isolation test" })
  .eq("id", contactB.id)
  .select("id");

check(
  "tenant A cannot update tenant B's contact",
  (updated?.length ?? 0) === 0,
  updateError?.message ?? `rows updated: ${updated?.length ?? 0}`,
);

const { data: deleted, error: deleteError } = await clientA
  .from("contacts")
  .delete()
  .eq("id", contactB.id)
  .select("id");

check(
  "tenant A cannot delete tenant B's contact",
  (deleted?.length ?? 0) === 0,
  deleteError?.message ?? `rows deleted: ${deleted?.length ?? 0}`,
);

const { data: credentials, error: credentialsError } = await clientA
  .from("tenant_credentials")
  .select("id");

check(
  "a client cannot read tenant_credentials",
  (credentials?.length ?? 0) === 0,
  credentialsError?.message ?? `rows returned: ${credentials?.length ?? 0}`,
);

const { data: healthRows, error: healthError } = await clientA
  .from("health_events")
  .select("id");

check(
  "a client cannot read health_events",
  (healthRows?.length ?? 0) === 0,
  healthError?.message ?? `rows returned: ${healthRows?.length ?? 0}`,
);

const { data: tenantRows, error: tenantError } = await clientA
  .from("tenants")
  .select("id, business_name, provider_account_id");

check(
  "a client sees only their own tenant row",
  Boolean(tenantRows) && tenantRows.length <= 1,
  tenantError?.message ?? `rows returned: ${tenantRows?.length ?? 0}`,
);

for (const { client } of clients) {
  await client.auth.signOut();
}

console.log(failures === 0 ? "RESULT PASS" : `RESULT FAIL (${failures} checks failed)`);
process.exit(failures === 0 ? 0 : 1);
