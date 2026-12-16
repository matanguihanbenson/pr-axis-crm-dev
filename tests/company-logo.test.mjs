import { afterAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

/**
 * The company logo control previews at once with the shared optimistic save,
 * shows the exact loading label, and rolls back on refusal. The server actions
 * upload to the existing tenant-logos bucket, save companies.logo_url only for
 * the signed-in business, replace or remove the stored object, and refuse a
 * cross-business or invalid file without changing the saved logo.
 */

const componentSource = readFileSync("components/client/CompanyLogoControl.tsx", "utf8");
const actionSource = readFileSync("app/(client)/companies/logo-actions.ts", "utf8");
const companiesSource = readFileSync("lib/db/companies.ts", "utf8");

test("the logo control previews immediately, names the loading toast and rolls back", () => {
  assert.match(componentSource, /from "@\/components\/shared\/useOptimisticSave"/);
  assert.match(componentSource, /loading: "Saving the logo\.\.\."/);
  assert.match(componentSource, /URL\.createObjectURL\(file\)/);
  assert.match(componentSource, /mutate\(previewUrl, \{ kind: "upload", file, previewUrl \}\)/);
  assert.match(componentSource, /uploadCompanyLogoAction/);
  assert.match(componentSource, /removeCompanyLogoAction/);
  assert.match(componentSource, /onError: \(detail, args\) => \{/);
  assert.match(componentSource, /setError\(detail\)/);
  assert.match(componentSource, /toastFailed\("save the logo", detail\)/);
  assert.match(componentSource, /router\.refresh\(\)/);
});

test("the logo action uses the tenant-logos bucket and writes the company logo only in its business", () => {
  assert.match(actionSource, /const LOGO_BUCKET = "tenant-logos"/);
  assert.match(actionSource, /uploadCompanyLogoAction/);
  assert.match(actionSource, /removeCompanyLogoAction/);
  assert.match(actionSource, /can\(session\.data\.role, "contacts\.write"\)/);
  assert.match(actionSource, /getCompanyLogo\(supabase, tenantId, companyId\)/);
  assert.match(actionSource, /setCompanyLogo\(supabase, tenantId, companyId, publicUrl\)/);
  assert.match(actionSource, /setCompanyLogo\(supabase, tenantId, companyId, null\)/);
  assert.match(companiesSource, /\.update\(\{ logo_url: logoUrl/);
  assert.match(companiesSource, /\.eq\("tenant_id", tenantId\)/);
});

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.log("SKIP company logo storage proof: Supabase environment is not set.");
} else {
  mock.module("server-only", () => ({}));
  mock.module("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

  const service = createClient(url, serviceKey, { auth: { persistSession: false } });
  const stamp = Date.now();
  let tenantA;
  let tenantB;
  let companyA;
  let companyB;
  let currentSession = null;

  const sessionModule = await import("@/lib/auth/session");
  mock.module("@/lib/auth/session", () => ({
    ...sessionModule,
    getClientSession: async () => currentSession,
  }));
  const supabaseModule = await import("@/lib/supabase/server");
  mock.module("@/lib/supabase/server", () => ({
    ...supabaseModule,
    getServerSupabase: async () => service,
  }));

  const { uploadCompanyLogoAction, removeCompanyLogoAction } = await import(
    "@/app/(client)/companies/logo-actions"
  );
  const { getCompanyLogo } = await import("@/lib/db/companies");

  async function cleanupStorage(tenantId, companyId) {
    const folder = `${tenantId}/companies/${companyId}`;
    const listed = await service.storage.from("tenant-logos").list(folder);
    if (listed.data?.length) {
      await service.storage.from("tenant-logos").remove(listed.data.map((row) => `${folder}/${row.name}`));
    }
  }

  async function makeTenant(label) {
    const row = await service
      .from("tenants")
      .insert({
        business_name: `Company Logo QA ${label} ${stamp}`,
        slug: `company-logo-qa-${label}-${stamp}`,
        status: "active",
        plan: "crm_system",
        provider: "plivo",
        timezone: "UTC",
        currency_code: "USD",
        a2p_status: "not_required",
      })
      .select("id")
      .single();
    assert.equal(row.error, null, String(row.error));
    return row.data.id;
  }

  async function makeCompany(tenantId, name) {
    const row = await service
      .from("companies")
      .insert({ tenant_id: tenantId, name, logo_url: null })
      .select("id")
      .single();
    assert.equal(row.error, null, String(row.error));
    return row.data.id;
  }

  tenantA = await makeTenant("a");
  tenantB = await makeTenant("b");
  companyA = await makeCompany(tenantA, `Logo Co A ${stamp}`);
  companyB = await makeCompany(tenantB, `Logo Co B ${stamp}`);
  currentSession = {
    ok: true,
    data: {
      tenant: { id: tenantA },
      role: "client_admin",
      userId: crypto.randomUUID(),
      email: `company-logo-${stamp}@example.com`,
    },
  };

  afterAll(async () => {
    if (tenantA && companyA) await cleanupStorage(tenantA, companyA);
    if (tenantB && companyB) await cleanupStorage(tenantB, companyB);
    for (const tenantId of [tenantA, tenantB].filter(Boolean)) {
      await service.from("audit_log").delete().eq("tenant_id", tenantId);
      await service.from("tenants").delete().eq("id", tenantId);
    }
  });

  test("an invalid image type is refused without changing the saved logo", async () => {
    const form = new FormData();
    form.set("logo", new File([new Uint8Array([1, 2, 3])], "logo.gif", { type: "image/gif" }));
    const refused = await uploadCompanyLogoAction(companyA, form);
    assert.ok(refused.error);
    assert.match(refused.error, /PNG or JPG/);
    const row = await getCompanyLogo(service, tenantA, companyA);
    assert.equal(row.ok, true);
    assert.equal(row.ok ? row.data?.logo_url : "x", null);
  });

  test("the owner uploads a company logo, stores it and removes it", async () => {
    const form = new FormData();
    form.set(
      "logo",
      new File(
        [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])],
        "logo.png",
        { type: "image/png" },
      ),
    );
    const saved = await uploadCompanyLogoAction(companyA, form);
    assert.equal(saved.error, null, String(saved.error));
    const logoUrl = saved.value;
    assert.ok(logoUrl?.includes(`/storage/v1/object/public/tenant-logos/${tenantA}/companies/${companyA}/`));
    assert.equal(saved.logoUrl, logoUrl);

    const row = await service.from("companies").select("logo_url").eq("id", companyA).single();
    assert.equal(row.error, null, String(row.error));
    assert.equal(row.data.logo_url, logoUrl);

    const response = await fetch(logoUrl);
    assert.equal(response.ok, true, `public logo fetch ${response.status}`);

    const removed = await removeCompanyLogoAction(companyA);
    assert.equal(removed.error, null, String(removed.error));
    assert.equal(removed.value, null);
    const afterRemove = await service.from("companies").select("logo_url").eq("id", companyA).single();
    assert.equal(afterRemove.error, null, String(afterRemove.error));
    assert.equal(afterRemove.data.logo_url, null);
    const listed = await service.storage.from("tenant-logos").list(`${tenantA}/companies/${companyA}`);
    assert.equal(listed.error, null, String(listed.error));
    assert.deepEqual(listed.data ?? [], []);
  });

  test("another business's company cannot be changed from this session", async () => {
    const form = new FormData();
    form.set(
      "logo",
      new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "logo.png", { type: "image/png" }),
    );
    const refused = await uploadCompanyLogoAction(companyB, form);
    assert.ok(refused.error);
    assert.match(refused.error, /did not save/);
    const row = await service.from("companies").select("logo_url").eq("id", companyB).single();
    assert.equal(row.error, null, String(row.error));
    assert.equal(row.data.logo_url, null);
    const removed = await removeCompanyLogoAction(companyB);
    assert.ok(removed.error);
  });
}
