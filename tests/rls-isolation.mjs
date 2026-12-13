import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * Tenant isolation gate, spec section 4.2 and QA gate 3.
 *
 * Provisions two throwaway dev tenants, one owner each, and one contact per
 * tenant with the service role, then proves with two anon sessions that neither
 * tenant can read, update or delete the other's rows. It proves the fixture
 * first, so a zero-row pass cannot be an empty database. Everything it creates
 * is deleted at the end.
 *
 * It then covers every table in public, not a subset: the catalog says which
 * column owns a row and what each policy says, and a client of A makes a real
 * cross-tenant read and a no-op cross-tenant write against B's rows.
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

async function createMail(tenantId, label) {
  const { data, error } = await service
    .from("mail_messages")
    .insert({
      tenant_id: tenantId,
      tenant_code: `isolation-qa-${stamp}-${label}`,
      address: `isolation-qa-${stamp}-${label}@mail.example.com`,
      sender: `sender-${label}@example.com`,
      subject: `Isolation mail ${label}`,
      body_text: `Body ${label}`,
      thread_key: `thread-${stamp}-${label}`,
      provider_message_id: `mail-isolation-${stamp}-${label}`,
      state: "quarantined",
    })
    .select("id, tenant_id")
    .single();
  if (error) throw new Error(`create mail ${label}: ${error.message}`);
  return data;
}

async function createLedger(tenantId, label) {
  const { data, error } = await service
    .from("mail_send_ledger")
    .insert({ tenant_id: tenantId, cost_micros: 100 + (label === "a" ? 1 : 2) })
    .select("id, tenant_id")
    .single();
  if (error) throw new Error(`create ledger ${label}: ${error.message}`);
  return data;
}

async function createSender(tenantId, label) {
  const { data, error } = await service
    .from("mail_thread_senders")
    .insert({
      tenant_id: tenantId,
      thread_key: `thread-${stamp}-${label}`,
      address: `sender-${label}-${stamp}@example.com`,
      mail_check: { spf: "pass", dkim: "pass", dmarc: "pass" },
    })
    .select("id, tenant_id, address")
    .single();
  if (error) throw new Error(`create sender ${label}: ${error.message}`);
  return data;
}

async function createOutbox(tenantId, label) {
  const { data, error } = await service
    .from("mail_outbox")
    .insert({
      tenant_id: tenantId,
      message_key: `isolation-outbox-${stamp}-${label}`,
      reason: "test",
      state: "sent",
    })
    .select("id, tenant_id")
    .single();
  if (error) throw new Error(`create outbox ${label}: ${error.message}`);
  return data;
}

async function createDomain(tenantId, label) {
  const { data, error } = await service
    .from("mail_sending_domains")
    .insert({
      tenant_id: tenantId,
      domain: `isolation-domain-${stamp}-${label}.example`,
      dkim_selector: "pr-axis",
      dkim_public_key: "MIIBfake",
    })
    .select("id, tenant_id")
    .single();
  if (error) throw new Error(`create domain ${label}: ${error.message}`);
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
  await service
    .from("mail_messages")
    .delete()
    .like("provider_message_id", `mail-isolation-${stamp}-%`);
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
let sql;

async function coverAllTables(tenantB, userB, slugB) {
  sql = connectDatabase(databaseUrlFromEnv());
  const tables = await sql`
    select c.relname as name,
           c.relrowsecurity as rls,
           (select array_agg(a.attname order by a.attnum)
              from pg_attribute a
             where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped) as columns,
           has_table_privilege('authenticated', c.oid, 'select') as auth_select,
           has_table_privilege('authenticated', c.oid, 'update') as auth_update
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
    order by c.relname
  `;
  const policies = await sql`
    select tablename, cmd, roles::text as roles, qual, with_check
    from pg_policies
    where schemaname = 'public'
  `;

  const global = new Set(["guides", "providers"]);
  let covered = 0;

  for (const table of tables) {
    const name = table.name;
    const columns = table.columns ?? [];
    const owner = columns.includes("tenant_id")
      ? { column: "tenant_id", value: tenantB }
      : columns.includes("user_id")
        ? { column: "user_id", value: userB }
        : name === "tenants"
          ? { column: "id", value: tenantB }
          : null;

    let rowsForB = null;
    if (owner) {
      const counted = await service
        .from(name)
        .select("*", { count: "exact", head: true })
        .eq(owner.column, owner.value);
      rowsForB = counted.count ?? 0;
    }

    let read = clientA.from(name).select("*").limit(1);
    if (owner) read = read.eq(owner.column, owner.value);
    const got = await read;

    let readPass;
    let readDetail;
    if (!table.auth_select) {
      readPass = Boolean(got.error) || (got.data?.length ?? 0) === 0;
      readDetail = got.error?.message ?? "no authenticated grant, so 0 rows";
    } else if (global.has(name)) {
      readPass = !got.error;
      readDetail = `global content, ${got.data?.length ?? 0} row(s) readable`;
    } else {
      readPass = !got.error && (got.data?.length ?? 0) === 0;
      readDetail =
        got.error?.message ??
        `cross-tenant rows: ${got.data?.length ?? 0} of ${rowsForB ?? "?"} B row(s)`;
    }

    const clientPolicies = policies.filter(
      (policy) =>
        policy.tablename === name &&
        (policy.roles.includes("authenticated") || policy.roles.includes("public")),
    );
    const badWrite = clientPolicies.filter((policy) => {
      if (policy.cmd === "SELECT") return false;
      const rule = `${policy.qual ?? ""} ${policy.with_check ?? ""}`;
      return !/app_current_tenant_id|auth\.uid|is_praxis_admin/.test(rule);
    });

    let writePass = badWrite.length === 0;
    let writeDetail;
    if (!table.auth_update) {
      writeDetail = "no authenticated update grant";
    } else if (!owner) {
      writeDetail = "no ownership column to filter";
    } else {
      const noop =
        owner.column === "tenant_id"
          ? { tenant_id: owner.value }
          : owner.column === "user_id"
            ? { user_id: owner.value }
            : name === "tenants"
              ? { slug: slugB }
              : { [owner.column]: owner.value };
      const written = await clientA
        .from(name)
        .update(noop)
        .eq(owner.column, owner.value)
        .select("*");
      writePass = writePass && (Boolean(written.error) || (written.data?.length ?? 0) === 0);
      writeDetail = `write ${written.error?.message ?? `${written.data?.length ?? 0} row(s)`}`;
    }

    const policyDetail =
      badWrite.length > 0
        ? `policy without an owner rule: ${badWrite.map((policy) => policy.cmd).join(", ")}`
        : clientPolicies.length === 0
          ? "no client policy"
          : "policy has an owner rule";

    check(
      `table ${name}`,
      table.rls && readPass && writePass,
      `${table.rls ? "RLS on" : "RLS OFF"}; ${readDetail}; ${writeDetail}; ${policyDetail}; ${rowsForB ?? "not counted"} B row(s)`,
    );
    if (table.rls && readPass && writePass) covered += 1;
  }

  check(
    "every table in public has a passing verdict",
    covered === tables.length && tables.length >= 53,
    `${covered} of ${tables.length} tables`,
  );
}

try {
  const tenantA = await createTenant("a");
  const tenantB = await createTenant("b");
  const ownerA = await createOwner(tenantA, "a");
  const ownerB = await createOwner(tenantB, "b");
  const contactA = await createContact(tenantA, "a");
  const contactB = await createContact(tenantB, "b");
  const companyA = await createCompany(tenantA, "a");
  const companyB = await createCompany(tenantB, "b");
  const mailA = await createMail(tenantA, "a");
  const mailB = await createMail(tenantB, "b");
  const ledgerA = await createLedger(tenantA, "a");
  const ledgerB = await createLedger(tenantB, "b");
  const senderA = await createSender(tenantA, "a");
  const senderB = await createSender(tenantB, "b");
  const outboxA = await createOutbox(tenantA, "a");
  const outboxB = await createOutbox(tenantB, "b");
  const domainA = await createDomain(tenantA, "a");
  const domainB = await createDomain(tenantB, "b");
  const tokenA = await service
    .from("mail_reply_tokens")
    .insert({ tenant_id: tenantA, thread_key: `thread-${stamp}-a`, token_hash: `hash-${stamp}-a` })
    .select("id")
    .single();
  if (tokenA.error) throw new Error(`create reply token: ${tokenA.error.message}`);
  const orphanMail = await service
    .from("mail_messages")
    .insert({
      tenant_id: null,
      tenant_code: `isolation-qa-${stamp}-ghost`,
      address: `isolation-qa-${stamp}-ghost@mail.example.com`,
      sender: "stranger@example.com",
      subject: "Guessed code",
      body_text: "No tenant",
      provider_message_id: `mail-isolation-${stamp}-orphan`,
      state: "failed",
    })
    .select("id")
    .single();
  if (orphanMail.error) throw new Error(`create orphan mail: ${orphanMail.error.message}`);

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

  const ownMailA = await clientA
    .from("mail_messages")
    .select("id, subject")
    .eq("id", mailA.id)
    .maybeSingle();
  check(
    "the fixture works: tenant A reads its own mail row",
    ownMailA.data?.id === mailA.id,
    ownMailA.error?.message,
  );

  const ownMailB = await clientB
    .from("mail_messages")
    .select("id")
    .eq("id", mailB.id)
    .maybeSingle();
  check(
    "the fixture works: tenant B reads its own mail row",
    ownMailB.data?.id === mailB.id,
    ownMailB.error?.message,
  );

  const leakedMail = await clientA
    .from("mail_messages")
    .select("id")
    .eq("id", mailB.id);
  check(
    "tenant A cannot select tenant B's mail row",
    (leakedMail.data?.length ?? 0) === 0,
    leakedMail.error?.message ?? `rows returned: ${leakedMail.data?.length ?? 0}`,
  );

  const listedMail = await clientA
    .from("mail_messages")
    .select("id")
    .eq("tenant_id", tenantB);
  check(
    "tenant A cannot list tenant B's mail by tenant id",
    (listedMail.data?.length ?? 0) === 0,
    listedMail.error?.message ?? `rows returned: ${listedMail.data?.length ?? 0}`,
  );

  const updatedMail = await clientA
    .from("mail_messages")
    .update({ state: "forwarded" })
    .eq("id", mailB.id)
    .select("id");
  check(
    "tenant A cannot change tenant B's mail state",
    (updatedMail.data?.length ?? 0) === 0,
    updatedMail.error?.message ?? `rows changed: ${updatedMail.data?.length ?? 0}`,
  );

  const orphanRead = await clientA
    .from("mail_messages")
    .select("id")
    .eq("id", orphanMail.data.id);
  check(
    "a client cannot read mail with no tenant",
    (orphanRead.data?.length ?? 0) === 0,
    orphanRead.error?.message ?? `rows returned: ${orphanRead.data?.length ?? 0}`,
  );

  const ownLedgerA = await clientA
    .from("mail_send_ledger")
    .select("id, cost_micros")
    .eq("id", ledgerA.id)
    .maybeSingle();
  check(
    "the fixture works: tenant A reads its own send counter",
    ownLedgerA.data?.id === ledgerA.id,
    ownLedgerA.error?.message,
  );

  const leakedLedger = await clientA
    .from("mail_send_ledger")
    .select("id")
    .eq("id", ledgerB.id);
  check(
    "tenant A cannot read tenant B's send counter",
    (leakedLedger.data?.length ?? 0) === 0,
    leakedLedger.error?.message ?? `rows returned: ${leakedLedger.data?.length ?? 0}`,
  );

  const forgedLedger = await clientA
    .from("mail_send_ledger")
    .insert({ tenant_id: tenantA, cost_micros: 1 })
    .select("id");
  check(
    "a client cannot write the send counter",
    (forgedLedger.data?.length ?? 0) === 0,
    forgedLedger.error?.message ?? `rows returned: ${forgedLedger.data?.length ?? 0}`,
  );

  const ownSenderA = await clientA
    .from("mail_thread_senders")
    .select("id, address")
    .eq("id", senderA.id)
    .maybeSingle();
  check(
    "the fixture works: tenant A reads its own verified sender",
    ownSenderA.data?.id === senderA.id,
    ownSenderA.error?.message,
  );

  const leakedSender = await clientA
    .from("mail_thread_senders")
    .select("id")
    .eq("id", senderB.id);
  check(
    "tenant A cannot read tenant B's verified sender",
    (leakedSender.data?.length ?? 0) === 0,
    leakedSender.error?.message ?? `rows returned: ${leakedSender.data?.length ?? 0}`,
  );

  const ownOutboxA = await clientA
    .from("mail_outbox")
    .select("id, state")
    .eq("id", outboxA.id)
    .maybeSingle();
  check(
    "the fixture works: tenant A reads its own sent mail record",
    ownOutboxA.data?.id === outboxA.id,
    ownOutboxA.error?.message,
  );

  const leakedOutbox = await clientA
    .from("mail_outbox")
    .select("id")
    .eq("id", outboxB.id);
  check(
    "tenant A cannot read tenant B's sent mail record",
    (leakedOutbox.data?.length ?? 0) === 0,
    leakedOutbox.error?.message ?? `rows returned: ${leakedOutbox.data?.length ?? 0}`,
  );

  const forgedOutbox = await clientA
    .from("mail_outbox")
    .insert({ tenant_id: tenantA, message_key: `forged-${stamp}`, reason: "test" })
    .select("id");
  check(
    "a client cannot write a sent mail record",
    (forgedOutbox.data?.length ?? 0) === 0,
    forgedOutbox.error?.message ?? `rows returned: ${forgedOutbox.data?.length ?? 0}`,
  );

  const ownDomainA = await clientA
    .from("mail_sending_domains")
    .select("id, domain, state")
    .eq("id", domainA.id)
    .maybeSingle();
  check(
    "the fixture works: tenant A reads its own sending domain",
    ownDomainA.data?.id === domainA.id,
    ownDomainA.error?.message,
  );

  const leakedDomain = await clientA
    .from("mail_sending_domains")
    .select("id")
    .eq("id", domainB.id);
  check(
    "tenant A cannot read tenant B's sending domain",
    (leakedDomain.data?.length ?? 0) === 0,
    leakedDomain.error?.message ?? `rows returned: ${leakedDomain.data?.length ?? 0}`,
  );

  const forgedDomain = await clientA
    .from("mail_sending_domains")
    .insert({
      tenant_id: tenantA,
      domain: `forged-${stamp}.example`,
      dkim_selector: "pr-axis",
      dkim_public_key: "MIIBfake",
    })
    .select("id");
  check(
    "a client cannot write a sending domain",
    (forgedDomain.data?.length ?? 0) === 0,
    forgedDomain.error?.message ?? `rows returned: ${forgedDomain.data?.length ?? 0}`,
  );

  const changedDomain = await clientA
    .from("mail_sending_domains")
    .update({ state: "verified" })
    .eq("id", domainB.id)
    .select("id");
  check(
    "tenant A cannot change tenant B's sending domain",
    (changedDomain.data?.length ?? 0) === 0,
    changedDomain.error?.message ?? `rows changed: ${changedDomain.data?.length ?? 0}`,
  );

  const tokenRead = await clientA.from("mail_reply_tokens").select("id");
  check(
    "a client cannot read reply tokens",
    (tokenRead.data?.length ?? 0) === 0,
    tokenRead.error?.message ?? `rows returned: ${tokenRead.data?.length ?? 0}`,
  );

  const forgedSender = await clientA
    .from("mail_thread_senders")
    .insert({ tenant_id: tenantA, thread_key: "forged", address: "x@example.com" })
    .select("id");
  check(
    "a client cannot write a verified sender",
    (forgedSender.data?.length ?? 0) === 0,
    forgedSender.error?.message ?? `rows returned: ${forgedSender.data?.length ?? 0}`,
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

  const changedCompany = await clientA
    .from("companies")
    .update({ name: "Isolation changed" })
    .eq("id", companyB.id)
    .select("id");
  check(
    "tenant A cannot change tenant B's company",
    (changedCompany.data?.length ?? 0) === 0,
    changedCompany.error?.message ?? `rows changed: ${changedCompany.data?.length ?? 0}`,
  );

  const ownPerson = await clientA
    .from("contacts")
    .insert({
      tenant_id: tenantA,
      name: `Isolation Person a ${stamp}`,
      email: `isolation-person-a-${stamp}@example.com`,
      source: "manual",
      lifecycle: "won",
      won_at: new Date().toISOString(),
    })
    .select("id");
  check(
    "tenant A can add a person to its own list",
    (ownPerson.data?.length ?? 0) === 1,
    ownPerson.error?.message ?? `rows returned: ${ownPerson.data?.length ?? 0}`,
  );

  const forgedPerson = await clientA
    .from("contacts")
    .insert({
      tenant_id: tenantB,
      name: `Isolation Person forged ${stamp}`,
      email: `isolation-person-forged-${stamp}@example.com`,
      source: "manual",
      lifecycle: "won",
      won_at: new Date().toISOString(),
    })
    .select("id");
  check(
    "tenant A cannot add a person to tenant B's list",
    (forgedPerson.data?.length ?? 0) === 0,
    forgedPerson.error?.message ?? `rows returned: ${forgedPerson.data?.length ?? 0}`,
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

  await coverAllTables(tenantB, ownerB.userId, `isolation-qa-${stamp}-b`);
} catch (cause) {
  check("the isolation fixture runs", false, cause instanceof Error ? cause.message : String(cause));
} finally {
  if (clientA) await clientA.auth.signOut();
  if (clientB) await clientB.auth.signOut();
  await cleanup();
  if (sql) await sql.close();
}

console.log(failures === 0 ? "RESULT PASS" : `RESULT FAIL (${failures} checks failed)`);
process.exit(failures === 0 ? 0 : 1);
