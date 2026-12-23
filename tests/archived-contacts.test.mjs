import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

/**
 * Archived contacts live on their own page. That page reads archived rows only,
 * leaves active and removed people out, and the header count matches. Restoring
 * through the bulk action puts the person back on Contacts and out of Archived,
 * and restoring the same person twice is safe. Old ?archived=on links redirect
 * to the new page.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.log("SKIP archived contacts test: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));
const revalidated = [];
mock.module("next/cache", () => ({
  revalidatePath: (path) => revalidated.push(path),
  revalidateTag: () => {},
}));
mock.module("@/lib/auth/modules", () => ({
  requireFeatureEnabled: async () => {},
}));

let currentSession;
let signedClient;
mock.module("@/lib/auth/session", () => ({
  getClientSession: async () => currentSession,
}));
mock.module("@/lib/supabase/server", () => ({
  getServerSupabase: async () => signedClient,
}));

const { listContacts, countContacts } = await import("@/lib/db/contacts");
const { setContactsArchivedAction } = await import("@/app/(client)/bulk/actions");
const { loadArchivedContactsPageAction } = await import("@/app/(client)/contacts/archived/actions");
const { contactsArchivedRedirect } = await import("@/lib/contacts-list");

const service = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const stamp = Date.now();
const password = `Archive-${stamp}`;
let tenantId;
let userId;
let signed;
let archivedId;
let archivedLeadId;
let activeId;
let removedId;
let removedArchivedId;
const users = [];

async function addContact(values) {
  const { data, error } = await service
    .from("contacts")
    .insert({ tenant_id: tenantId, source: "manual", lifecycle: "won", ...values })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  return data.id;
}

beforeAll(async () => {
  const tenant = await service
    .from("tenants")
    .insert({
      business_name: `Archived contacts QA ${stamp}`,
      slug: `archived-contacts-qa-${stamp}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      phone_number: `+1555${String(stamp).slice(-5)}9`,
      timezone: "UTC",
      currency_code: "USD",
      a2p_status: "not_required",
    })
    .select("id")
    .single();
  assert.equal(tenant.error, null, String(tenant.error));
  tenantId = tenant.data.id;

  const email = `archived-contacts-${stamp}@example.com`;
  const created = await service.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  assert.equal(created.error, null, String(created.error));
  userId = created.data.user.id;
  users.push(userId);

  const member = await service
    .from("tenant_members")
    .insert({ tenant_id: tenantId, user_id: userId, role: "client_admin" });
  assert.equal(member.error, null, String(member.error));
  const profile = await service
    .from("profiles")
    .update({ tenant_id: tenantId, active_tenant_id: tenantId })
    .eq("id", userId);
  assert.equal(profile.error, null, String(profile.error));

  signed = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const signIn = await signed.auth.signInWithPassword({ email, password });
  assert.equal(signIn.error, null, String(signIn.error));
  signedClient = signed;

  currentSession = {
    ok: true,
    data: {
      userId,
      email,
      role: "client_admin",
      tenant: {
        id: tenantId,
        business_name: `Archived contacts QA ${stamp}`,
        timezone: "UTC",
        currency_code: "USD",
      },
      profile: { role: "client_admin", tenant_id: tenantId },
    },
  };

  const now = new Date().toISOString();
  const company = await service
    .from("companies")
    .insert({ tenant_id: tenantId, name: `Archived Co ${stamp}` })
    .select("id")
    .single();
  assert.equal(company.error, null, String(company.error));

  archivedId = await addContact({
    name: `Archived Person ${stamp}`,
    phone: `+1555${String(stamp).slice(-5)}1`,
    email: `archived-person-${stamp}@example.com`,
    won_at: now,
    last_activity_at: now,
    archived_at: now,
    company_id: company.data.id,
    tags: ["vip"],
  });
  archivedLeadId = await addContact({
    name: `Archived Lead ${stamp}`,
    phone: `+1555${String(stamp).slice(-5)}2`,
    lifecycle: "lead",
    archived_at: now,
    tags: [],
  });
  activeId = await addContact({
    name: `Active Person ${stamp}`,
    phone: `+1555${String(stamp).slice(-5)}3`,
    won_at: now,
    tags: [],
  });
  removedId = await addContact({
    name: `Removed Person ${stamp}`,
    phone: `+1555${String(stamp).slice(-5)}4`,
    won_at: now,
    deleted_at: now,
    tags: [],
  });
  removedArchivedId = await addContact({
    name: `Removed Archived Person ${stamp}`,
    phone: `+1555${String(stamp).slice(-5)}5`,
    won_at: now,
    deleted_at: now,
    archived_at: now,
    tags: [],
  });
});

afterAll(async () => {
  if (signed) await signed.auth.signOut();
  if (tenantId) {
    await service.from("audit_log").delete().eq("tenant_id", tenantId);
    await service.from("contacts").delete().eq("tenant_id", tenantId);
    await service.from("companies").delete().eq("tenant_id", tenantId);
    await service.from("tenants").delete().eq("id", tenantId);
  }
  for (const id of users) await service.auth.admin.deleteUser(id);
});

test("the archived list shows archived contacts only and leaves active and removed people out", async () => {
  const listed = await listContacts(service, tenantId, { onlyArchived: true });
  assert.equal(listed.ok, true, JSON.stringify(listed));
  if (!listed.ok) return;
  assert.deepEqual(
    listed.data.map((row) => row.id).sort(),
    [archivedId, archivedLeadId].sort(),
    "only live archived rows are listed",
  );
  assert.equal(listed.data.some((row) => row.id === activeId), false, "active people stay out");
  assert.equal(listed.data.some((row) => row.id === removedId), false, "removed people stay out");
  assert.equal(
    listed.data.some((row) => row.id === removedArchivedId),
    false,
    "a removed person stays out even with an archived_at value",
  );

  const count = await countContacts(service, tenantId, { onlyArchived: true });
  assert.equal(count.ok, true, JSON.stringify(count));
  if (!count.ok) return;
  assert.equal(count.data, 2, "the Archived button count matches the archived list");

  const searched = await listContacts(service, tenantId, {
    onlyArchived: true,
    search: `Archived Person ${stamp}`,
  });
  assert.equal(searched.ok, true, JSON.stringify(searched));
  if (searched.ok) assert.deepEqual(searched.data.map((row) => row.id), [archivedId]);
  const searchedCount = await countContacts(service, tenantId, {
    onlyArchived: true,
    search: `Archived Person ${stamp}`,
  });
  assert.equal(searchedCount.ok, true);
  if (searchedCount.ok) assert.equal(searchedCount.data, 1);
});

test("the archived page action loads one archived-only page with the total count", async () => {
  signedClient = signed;
  const page = await loadArchivedContactsPageAction({ q: "", page: 1 });
  assert.equal(page.ok, true, JSON.stringify(page));
  if (!page.ok) return;
  assert.deepEqual(
    page.data.rows.map((row) => row.id).sort(),
    [archivedId, archivedLeadId].sort(),
  );
  assert.equal(page.data.total, 2);
  assert.equal(page.data.allTotal, 2);

  const searched = await loadArchivedContactsPageAction({
    q: `Archived Person ${stamp}`,
    page: 1,
  });
  assert.equal(searched.ok, true, JSON.stringify(searched));
  if (!searched.ok) return;
  assert.deepEqual(searched.data.rows.map((row) => row.id), [archivedId]);
  assert.equal(searched.data.total, 1);
  assert.equal(searched.data.allTotal, 2);
});

test("a restore through the action returns the contact to Contacts and out of Archived", async () => {
  signedClient = signed;
  revalidated.length = 0;
  const result = await setContactsArchivedAction({ ids: [archivedId], archived: false });
  assert.equal(result.error, null, JSON.stringify(result));
  assert.equal(result.changed, 1);
  assert.ok(revalidated.includes("/contacts/archived"), "the archived page cache is refreshed");

  const active = await listContacts(service, tenantId, { lifecycle: "won" });
  assert.equal(active.ok, true, JSON.stringify(active));
  if (!active.ok) return;
  const restored = active.data.find((row) => row.id === archivedId);
  assert.ok(restored, "the person is back on Contacts");
  assert.equal(restored.archived_at, null);

  const archived = await listContacts(service, tenantId, { onlyArchived: true });
  assert.equal(archived.ok, true, JSON.stringify(archived));
  if (!archived.ok) return;
  assert.equal(archived.data.some((row) => row.id === archivedId), false, "the person left Archived");
  assert.equal(archived.data.some((row) => row.id === archivedLeadId), true);

  const count = await countContacts(service, tenantId, { onlyArchived: true });
  assert.equal(count.ok, true);
  if (count.ok) assert.equal(count.data, 1);

  const page = await loadArchivedContactsPageAction({ q: "", page: 1 });
  assert.equal(page.ok, true, JSON.stringify(page));
  if (page.ok) {
    assert.equal(page.data.rows.some((row) => row.id === archivedId), false);
    assert.equal(page.data.total, 1);
  }
});

test("restoring a contact twice is safe", async () => {
  signedClient = signed;
  const again = await setContactsArchivedAction({ ids: [archivedId], archived: false });
  assert.equal(again.error, null, JSON.stringify(again));
  assert.equal(again.changed, 1);

  const row = await service
    .from("contacts")
    .select("archived_at, deleted_at")
    .eq("id", archivedId)
    .maybeSingle();
  assert.equal(row.error, null, String(row.error));
  assert.equal(row.data.archived_at, null);
  assert.equal(row.data.deleted_at, null);

  const active = await listContacts(service, tenantId, { lifecycle: "won" });
  assert.equal(active.ok, true);
  if (active.ok) assert.equal(active.data.some((item) => item.id === archivedId), true);
  const archived = await listContacts(service, tenantId, { onlyArchived: true });
  assert.equal(archived.ok, true);
  if (archived.ok) assert.equal(archived.data.some((item) => item.id === archivedId), false);
});

test("old ?archived=on links land on /contacts/archived and the old checkbox is gone", () => {
  assert.equal(contactsArchivedRedirect({ archived: "on" }), "/contacts/archived");
  assert.equal(contactsArchivedRedirect({ archived: "off" }), null);
  assert.equal(contactsArchivedRedirect({}), null);

  const page = readFileSync("app/(client)/contacts/page.tsx", "utf8");
  assert.match(page, /contactsArchivedRedirect\(params\)/);
  assert.match(page, /redirect\(archivedHref\)/);
  assert.match(page, /href="\/contacts\/archived"/);
  assert.match(page, /Archived \(\$\{archivedCount\.data\}\)/);
  assert.doesNotMatch(page, /includeArchived:\s*showArchived/);

  const filters = readFileSync("components/client/ContactFilters.tsx", "utf8");
  assert.equal(filters.includes("Show archived"), false);
  assert.equal(filters.includes("showArchived"), false);

  const browser = readFileSync("components/client/ContactsBrowser.tsx", "utf8");
  assert.equal(browser.includes("showArchived"), false);
  assert.equal(browser.includes('params.set("archived"'), false);

  const archivedPage = readFileSync("app/(client)/contacts/archived/page.tsx", "utf8");
  assert.match(archivedPage, /title="Archived contacts"/);
  assert.match(archivedPage, /Back to contacts/);
  assert.match(archivedPage, /<ArchivedContactsBrowser/);

  const archivedBrowser = readFileSync("components/client/ArchivedContactsBrowser.tsx", "utf8");
  assert.match(archivedBrowser, /<SelectionProvider ids=/);
  assert.match(archivedBrowser, /<DataTable[\s\S]*?select\b/);
  assert.match(archivedBrowser, /<Pagination/);
  assert.match(archivedBrowser, /SearchField/);
  assert.match(archivedBrowser, /setContactsArchivedAction\(\{ ids: batch, archived: false \}\)/);
  assert.match(archivedBrowser, /toast\.success\("Restored to contacts\."\)/);
  assert.match(archivedBrowser, /No archived contacts\./);

  const detailActions = readFileSync("components/client/ContactDetailActions.tsx", "utf8");
  assert.match(detailActions, /setContactsArchivedAction\(\{ ids: \[contact\.id\], archived: false \}\)/);
  assert.match(detailActions, /Restore contact/);
  assert.match(detailActions, /toast\.success\("Restored to contacts\."\)/);
  const identityCard = readFileSync("components/client/ContactIdentityCard.tsx", "utf8");
  assert.match(identityCard, /Badge tone="warn">Archived<\/Badge>/);
});
