import { createClient } from "@supabase/supabase-js";

/**
 * Tenant isolation gate, spec section 4.2 and QA gate 3.
 *
 * Provisions two throwaway dev tenants, one owner each, and one contact per
 * tenant with the service role, then proves with two anon sessions that neither
 * tenant can read, update or delete the other's rows. It proves the fixture
 * first, so a zero-row pass cannot be an empty database. Everything it creates
 * is deleted at the end.
 *
 * Run: npm run test:rls
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.error("Tenant isolation gate needs NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}

const service = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const stamp = Date.now();
const password = `Isolation-${stamp}`;
const tenants = [];
const users = [];
let failures = 0;

function check(name, passed, detail = "") {
  console.log(`${passed ? "PASS" : "FAIL"} ${name}${detail ? `: ${detail}` : ""}`);
  if (!passed) failures += 1;
}

async function createTenant(label) {
  const { data, error } = await service
    .from("tenants")
    .insert({
      business_name: `Isolation QA ${label}`,
      slug: `isolation-qa-${stamp}-${label}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      phone_number: `+1555${String(stamp).slice(-6)}${label === "a" ? "1" : "2"}`,
      a2p_status: "not_required",
    })
    .select("id")
    .single();
  if (error) throw new Error(`create tenant ${label}: ${error.message}`);
  tenants.push(data.id);
  return data.id;
}

async function createOwner(tenantId, label) {
  const email = `isolation-${stamp}-${label}@example.com`;
  const created = await service.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (created.error) throw new Error(`create user ${label}: ${created.error.message}`);
  const userId = created.data.user.id;
  users.push(userId);

  const member = await service
    .from("tenant_members")
    .insert({ tenant_id: tenantId, user_id: userId, role: "client_admin" });
  if (member.error) throw new Error(`link member ${label}: ${member.error.message}`);

  const profile = await service
    .from("profiles")
    .update({ tenant_id: tenantId, active_tenant_id: tenantId })
    .eq("id", userId);
  if (profile.error) throw new Error(`set profile tenant ${label}: ${profile.error.message}`);
  return { email, userId };
}

async function createContact(tenantId, label) {
  const { data, error } = await service
    .from("contacts")
    .insert({
      tenant_id: tenantId,
      name: `Isolation Contact ${label}`,
      phone: `+1555${String(stamp).slice(-6)}9${label === "a" ? "1" : "2"}`,
      source: "manual",
    })
    .select("id, tenant_id, name")
    .single();
  if (error) throw new Error(`create contact ${label}: ${error.message}`);
  return data;
}

async function createCompany(tenantId, label) {
  const { data, error } = await service
    .from("companies")
    .insert({
      tenant_id: tenantId,
      name: `Isolation Company ${label} ${stamp}`,
    })
    .select("id, tenant_id, name")
    .single();
  if (error) throw new Error(`create company ${label}: ${error.message}`);
  return data;
}

async function signIn(email) {
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`sign in ${email}: ${error.message}`);
  return client;
}

async function cleanup() {
  for (const tenantId of tenants) {
    await service.from("contacts").delete().eq("tenant_id", tenantId);
    await service.from("tenant_module_features").delete().eq("tenant_id", tenantId);
    await service.from("tenant_modules").delete().eq("tenant_id", tenantId);
    await service.from("tenant_credentials").delete().eq("tenant_id", tenantId);
    await service.from("health_events").delete().eq("tenant_id", tenantId);
    await service.from("audit_log").delete().eq("tenant_id", tenantId);
    await service.from("tenant_members").delete().eq("tenant_id", tenantId);
  }
  for (const userId of users) {
    await service.auth.admin.deleteUser(userId);
  }
  for (const tenantId of tenants) {
    await service.from("tenants").delete().eq("id", tenantId);
  }
}

let clientA;
let clientB;

try {
  const tenantA = await createTenant("a");
  const tenantB = await createTenant("b");
  const ownerA = await createOwner(tenantA, "a");
  const ownerB = await createOwner(tenantB, "b");
  const contactA = await createContact(tenantA, "a");
  const contactB = await createContact(tenantB, "b");
  const companyA = await createCompany(tenantA, "a");
  const companyB = await createCompany(tenantB, "b");

  clientA = await signIn(ownerA.email);
  clientB = await signIn(ownerB.email);

  // The fixture must be readable by its own tenant, or an empty result below
  // would pass for the wrong reason.
  const ownA = await clientA
    .from("contacts")
    .select("id")
    .eq("id", contactA.id)
    .maybeSingle();
  check("the fixture works: tenant A reads its own contact", ownA.data?.id === contactA.id, ownA.error?.message);
  const ownB = await clientB
    .from("contacts")
    .select("id")
    .eq("id", contactB.id)
    .maybeSingle();
  check("the fixture works: tenant B reads its own contact", ownB.data?.id === contactB.id, ownB.error?.message);

  const { data: leaked, error: leakError } = await clientA
    .from("contacts")
    .select("id")
    .eq("id", contactB.id);
  check(
    "tenant A cannot select tenant B's contact",
    (leaked?.length ?? 0) === 0,
    leakError?.message ?? `rows returned: ${leaked?.length ?? 0}`,
  );

  const { data: listLeak, error: listError } = await clientA
    .from("contacts")
    .select("id")
    .eq("tenant_id", contactB.tenant_id);
  check(
    "tenant A cannot list tenant B's contacts by tenant id",
    (listLeak?.length ?? 0) === 0,
    listError?.message ?? `rows returned: ${listLeak?.length ?? 0}`,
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

  const stillThere = await service
    .from("contacts")
    .select("id, name")
    .eq("id", contactB.id)
    .maybeSingle();
  check(
    "tenant B's contact is unchanged after the cross-tenant attempts",
    stillThere.data?.name === contactB.name,
    stillThere.error?.message,
  );

  const ownSources = await clientA
    .from("lead_sources")
    .select("id")
    .eq("tenant_id", tenantA);
  check(
    "a tenant reads its own source list",
    (ownSources.data?.length ?? 0) === 8,
    ownSources.error?.message ?? `rows returned: ${ownSources.data?.length ?? 0}`,
  );

  const otherSources = await clientA
    .from("lead_sources")
    .select("id")
    .eq("tenant_id", tenantB);
  check(
    "tenant A cannot read tenant B's source list",
    (otherSources.data?.length ?? 0) === 0,
    otherSources.error?.message ?? `rows returned: ${otherSources.data?.length ?? 0}`,
  );

  const otherSourceUpdate = await clientA
    .from("lead_sources")
    .update({ label: "Isolation changed" })
    .eq("tenant_id", tenantB)
    .select("id");
  check(
    "tenant A cannot change tenant B's source list",
    (otherSourceUpdate.data?.length ?? 0) === 0,
    otherSourceUpdate.error?.message ?? `rows changed: ${otherSourceUpdate.data?.length ?? 0}`,
  );

  const ownCompany = await clientA
    .from("companies")
    .select("id")
    .eq("id", companyA.id)
    .maybeSingle();
  check("tenant A reads its own company", ownCompany.data?.id === companyA.id, ownCompany.error?.message);

  const ownCompanyB = await clientB
    .from("companies")
    .select("id")
    .eq("id", companyB.id)
    .maybeSingle();
  check("tenant B reads its own company", ownCompanyB.data?.id === companyB.id, ownCompanyB.error?.message);

  const leakedCompany = await clientA
    .from("companies")
    .select("id")
    .eq("id", companyB.id);
  check(
    "tenant A cannot read tenant B's company",
    (leakedCompany.data?.length ?? 0) === 0,
    leakedCompany.error?.message ?? `rows returned: ${leakedCompany.data?.length ?? 0}`,
  );

  const leakedCompanyB = await clientB
    .from("companies")
    .select("id")
    .eq("id", companyA.id);
  check(
    "tenant B cannot read tenant A's company",
    (leakedCompanyB.data?.length ?? 0) === 0,
    leakedCompanyB.error?.message ?? `rows returned: ${leakedCompanyB.data?.length ?? 0}`,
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
    Boolean(tenantRows) && tenantRows.length === 1 && tenantRows[0].id === tenantA,
    tenantError?.message ?? `rows returned: ${tenantRows?.length ?? 0}`,
  );

  const { data: otherTenant, error: otherTenantError } = await clientA
    .from("tenants")
    .select("id")
    .eq("id", tenantB)
    .maybeSingle();
  check(
    "tenant A cannot read tenant B's tenant row by id",
    otherTenant === null,
    otherTenantError?.message ?? (otherTenant ? "row returned" : ""),
  );
} catch (cause) {
  check("the isolation fixture runs", false, cause instanceof Error ? cause.message : String(cause));
} finally {
  if (clientA) await clientA.auth.signOut();
  if (clientB) await clientB.auth.signOut();
  await cleanup();
}

console.log(failures === 0 ? "RESULT PASS" : `RESULT FAIL (${failures} checks failed)`);
process.exit(failures === 0 ? 0 : 1);
