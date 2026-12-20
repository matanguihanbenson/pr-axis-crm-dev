import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * Files on a person and on a company, kept in the private R2 bucket that the
 * invoice files already use. A business can add one PDF, PNG, JPEG or CSV file
 * up to 10 MB, list it with its uploader and time, download it through a
 * five-minute signed link and remove it with the stored object. A wrong type or
 * an oversized file stores nothing. Another business reads, links and removes
 * nothing.
 */

let routeSession = null;
let routeUserClient = null;

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !anonKey || !serviceKey || !databaseUrl) {
  console.log("SKIP record-files test: Supabase environment is not set.");
} else {
  mock.module("server-only", () => ({}));
  mock.module("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));
  mock.module("@/lib/auth/session", () => ({
    getClientSession: async () => routeSession,
    getEnabledFeatureKeys: async () => ["core_crm:contacts"],
    getEnabledModuleIds: async () => ["core_crm"],
  }));
  mock.module("@/lib/supabase/server", () => ({ getServerSupabase: async () => routeUserClient }));
  mock.module("@/lib/supabase/admin", () => ({ getAdminSupabase: () => service }));
  mock.module("next/navigation", () => ({
    useRouter: () => ({ refresh() {} }),
    notFound: () => {
      throw new Error("NEXT_NOT_FOUND");
    },
  }));
  mock.module("@/components/shared/useToast", () => ({
    useToast: () => ({ success() {}, error() {}, show() {}, dismiss() {} }),
  }));
  mock.module("@/app/(client)/files/actions", () => ({
    uploadRecordFileAction: async () => ({ error: null }),
    deleteRecordFileAction: async () => ({ error: null }),
  }));

  const {
    addRecordFile,
    createRecordFileLink,
    listRecordFiles,
    removeRecordFile,
  } = await import("@/lib/db/record-files");
  const { FILE_SIGNED_URL_TTL_SECONDS } = await import("@/lib/file-storage");
  const {
    formatFileSize,
    INVOICE_FILE_MAX_BYTES,
    validateInvoiceFile,
  } = await import("@/lib/invoice-files");
  const { RECORD_FILE } = await import("@/lib/record-files");
  const { RecordFiles } = await import("@/components/client/files/RecordFiles");
  const route = await import("@/app/(client)/files/[fileId]/route");

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const db = connectDatabase(databaseUrl);

  const R2_ACCOUNT_ID = "qa-account";
  const R2_BUCKET = "qa-record-files";
  const R2_ORIGIN = `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;
  const R2_ENV = ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET_NAME"];
  const originalR2 = Object.fromEntries(R2_ENV.map((name) => [name, process.env[name]]));
  const r2Objects = new Map();
  const r2Requests = [];
  let realFetch;

  async function fakeR2(request) {
    const parsed = new URL(request.url);
    const segments = parsed.pathname
      .split("/")
      .filter(Boolean)
      .map((segment) => decodeURIComponent(segment));
    const key = segments.slice(1).join("/");
    const method = request.method.toUpperCase();
    const body = method === "PUT" ? new Uint8Array(await request.arrayBuffer()) : undefined;
    r2Requests.push({ method, key, headers: request.headers, body });
    if (method === "PUT") {
      r2Objects.set(key, body ?? new Uint8Array());
      return new Response(null, { status: 200 });
    }
    if (method === "DELETE") {
      r2Objects.delete(key);
      return new Response(null, { status: 204 });
    }
    if (method === "GET") {
      if (!parsed.searchParams.has("X-Amz-Signature")) return new Response("Forbidden", { status: 403 });
      const object = r2Objects.get(key);
      return object ? new Response(object, { status: 200 }) : new Response("Not found", { status: 404 });
    }
    return new Response("Method not allowed", { status: 405 });
  }

  const stamp = Date.now();
  const tenants = [];
  const users = [];
  const clients = [];
  let tenantA;
  let tenantB;
  let ownerA;
  let memberA;
  let ownerB;
  let clientA;
  let clientB;
  let memberClient;
  let contactA;
  let companyA;

  async function makeTenant(label) {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Record files QA ${label} ${stamp}`,
        slug: `record-files-qa-${label}-${stamp}`,
        status: "active",
        plan: "crm_system",
        provider: "plivo",
        a2p_status: "not_required",
        timezone: "UTC",
        currency_code: "USD",
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    tenants.push(data.id);
    return data.id;
  }

  async function makeUser(tenantId, label, role = "client_admin") {
    const email = `record-files-${label}-${stamp}@example.com`;
    const password = `RecordFiles-${stamp}`;
    const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
    assert.equal(created.error, null, String(created.error));
    users.push(created.data.user.id);
    const member = await service
      .from("tenant_members")
      .insert({ tenant_id: tenantId, user_id: created.data.user.id, role });
    assert.equal(member.error, null, String(member.error));
    const profile = await service
      .from("profiles")
      .update({
        tenant_id: tenantId,
        active_tenant_id: tenantId,
        full_name: role === "client_admin" ? `Owner ${label}` : `Member ${label}`,
      })
      .eq("id", created.data.user.id);
    assert.equal(profile.error, null, String(profile.error));
    const signed = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const signIn = await signed.auth.signInWithPassword({ email, password });
    assert.equal(signIn.error, null, String(signIn.error));
    clients.push(signed);
    return { client: signed, userId: created.data.user.id };
  }

  function sessionFor(tenantId, userId, role) {
    return { ok: true, data: { userId, role, tenant: { id: tenantId, status: "active" } } };
  }

  function storedEnv() {
    process.env.R2_ACCOUNT_ID = R2_ACCOUNT_ID;
    process.env.R2_ACCESS_KEY_ID = "qa-access-key";
    process.env.R2_SECRET_ACCESS_KEY = "qa-secret-key";
    process.env.R2_BUCKET_NAME = R2_BUCKET;
  }

  beforeAll(async () => {
    await db.unsafe(readFileSync("supabase/migrations/20261220030000_record_files.sql", "utf8"));
    realFetch = globalThis.fetch.bind(globalThis);
    globalThis.fetch = async (input, init) => {
      const target = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (target.startsWith(R2_ORIGIN)) {
        return fakeR2(input instanceof Request ? input : new Request(input, init));
      }
      return realFetch(input, init);
    };
    storedEnv();

    tenantA = await makeTenant("a");
    tenantB = await makeTenant("b");
    ownerA = await makeUser(tenantA, "a-owner");
    memberA = await makeUser(tenantA, "a-member", "client_user");
    ownerB = await makeUser(tenantB, "b-owner");
    clientA = ownerA.client;
    memberClient = memberA.client;
    clientB = ownerB.client;

    const contact = await service
      .from("contacts")
      .insert({
        tenant_id: tenantA,
        name: "File Person",
        email: `file-person-${stamp}@example.com`,
        source: "manual",
        lifecycle: "lead",
      })
      .select("id")
      .single();
    assert.equal(contact.error, null, String(contact.error));
    contactA = contact.data.id;

    const company = await service
      .from("companies")
      .insert({ tenant_id: tenantA, name: `File Co ${stamp}` })
      .select("id")
      .single();
    assert.equal(company.error, null, String(company.error));
    companyA = company.data.id;
  });

  afterAll(async () => {
    globalThis.fetch = realFetch;
    for (const name of R2_ENV) {
      if (originalR2[name] === undefined) delete process.env[name];
      else process.env[name] = originalR2[name];
    }
    for (const client of clients) await client.auth.signOut();
    for (const id of tenants) {
      await service.from("record_files").delete().eq("tenant_id", id);
      await service.from("contacts").delete().eq("tenant_id", id);
      await service.from("companies").delete().eq("tenant_id", id);
    }
    for (const id of users) await service.auth.admin.deleteUser(id);
    for (const id of tenants) await service.from("tenants").delete().eq("id", id);
    await db.close();
  });

  test("the empty list reads as no files yet on both a person and a company", async () => {
    for (const target of [
      { kind: "contact", id: contactA },
      { kind: "company", id: companyA },
    ]) {
      const listed = await listRecordFiles(clientA, tenantA, target);
      assert.equal(listed.ok, true, JSON.stringify(listed));
      assert.deepEqual(listed.data, []);
    }
    assert.equal(RECORD_FILE.empty, "No files yet.");
  });

  test("a PDF on a person is stored once, listed with its uploader and time, and removed", async () => {
    const bytes = new TextEncoder().encode("%PDF-1.4\nsigned contract\n");
    const file = new File([bytes], `Contract ${stamp}.pdf`, { type: "application/pdf" });

    const added = await addRecordFile(service, tenantA, { kind: "contact", id: contactA }, ownerA.userId, file);
    assert.equal(added.ok, true, added.ok ? "" : added.error);
    if (!added.ok) return;
    assert.equal(added.data.name, file.name);
    assert.equal(added.data.sizeBytes, bytes.byteLength);
    assert.equal(added.data.addedByName, "Owner a-owner");
    assert.match(added.data.addedOn, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(formatFileSize(bytes.byteLength), `${bytes.byteLength} B`);

    const { data: row, error } = await service
      .from("record_files")
      .select("storage_path, tenant_id, contact_id, company_id")
      .eq("id", added.data.id)
      .single();
    assert.equal(error, null, String(error));
    assert.equal(row.tenant_id, tenantA);
    assert.equal(row.contact_id, contactA);
    assert.equal(row.company_id, null);
    assert.match(row.storage_path, new RegExp(`^${tenantA}/${contactA}/[0-9a-f-]{36}$`));
    assert.ok(r2Objects.get(row.storage_path), "the bytes are in the private bucket");

    for (const client of [clientA, memberClient]) {
      const listed = await listRecordFiles(client, tenantA, { kind: "contact", id: contactA });
      assert.equal(listed.ok, true, JSON.stringify(listed));
      assert.equal(listed.data.length, 1);
      assert.equal(listed.data[0].addedByName, "Owner a-owner", "a Member reads the uploader name");
    }

    routeSession = sessionFor(tenantA, ownerA.userId, "client_admin");
    routeUserClient = clientA;
    const download = await route.GET(new Request(`http://localhost/files/${added.data.id}`), {
      params: Promise.resolve({ fileId: added.data.id }),
    });
    assert.equal(download.status, 302);
    const signed = new URL(download.headers.get("location"));
    assert.equal(signed.origin, R2_ORIGIN);
    assert.equal(signed.pathname, `/${R2_BUCKET}/${row.storage_path}`);
    assert.equal(signed.searchParams.get("X-Amz-Expires"), String(FILE_SIGNED_URL_TTL_SECONDS));
    assert.equal(signed.searchParams.has("public"), false);
    assert.equal(download.headers.get("cache-control"), "private, no-store");

    const link = await createRecordFileLink(clientA, tenantA, added.data.id);
    assert.equal(link.ok, true, link.ok ? "" : JSON.stringify(link.error));
    if (link.ok && link.data) {
      assert.equal(link.data.name, file.name);
      assert.equal(new URL(link.data.url).searchParams.get("X-Amz-Expires"), "300");
    }

    const removed = await removeRecordFile(service, tenantA, added.data.id);
    assert.equal(removed.ok, true, removed.ok ? "" : removed.error);
    if (removed.ok) assert.deepEqual(removed.data.target, { kind: "contact", id: contactA });
    assert.equal(r2Objects.has(row.storage_path), false, "the stored object is removed");
    const after = await service.from("record_files").select("id").eq("id", added.data.id).maybeSingle();
    assert.equal(after.data, null, "the row is removed");
  });

  test("a company keeps its own list, apart from a person's files", async () => {
    const png = new File([new Uint8Array([137, 80, 78, 71])], "Logo.png", { type: "image/png" });
    const added = await addRecordFile(service, tenantA, { kind: "company", id: companyA }, ownerA.userId, png);
    assert.equal(added.ok, true, added.ok ? "" : added.error);
    if (!added.ok) return;

    const companyList = await listRecordFiles(clientA, tenantA, { kind: "company", id: companyA });
    assert.equal(companyList.ok, true);
    assert.deepEqual(companyList.data.map((file) => file.name), ["Logo.png"]);
    const personList = await listRecordFiles(clientA, tenantA, { kind: "contact", id: contactA });
    assert.equal(personList.ok, true);
    assert.deepEqual(personList.data, [], "the person's list holds no company file");
  });

  test("a wrong type and an oversized file are refused and store nothing", async () => {
    const requestsBefore = r2Requests.length;
    const wrong = await addRecordFile(
      service,
      tenantA,
      { kind: "contact", id: contactA },
      ownerA.userId,
      new File(["plain"], "notes.txt", { type: "text/plain" }),
    );
    assert.equal(wrong.ok, false);
    if (!wrong.ok) assert.equal(wrong.error, "Only PDF, PNG, JPEG and CSV files can be added.");

    const big = await addRecordFile(
      service,
      tenantA,
      { kind: "contact", id: contactA },
      ownerA.userId,
      new File([new Uint8Array(INVOICE_FILE_MAX_BYTES + 1)], "big.pdf", { type: "application/pdf" }),
    );
    assert.equal(big.ok, false);
    if (!big.ok) assert.equal(big.error, "Each file must be 10 MB or smaller.");

    const empty = await addRecordFile(
      service,
      tenantA,
      { kind: "contact", id: contactA },
      ownerA.userId,
      new File([], "empty.pdf", { type: "application/pdf" }),
    );
    assert.equal(empty.ok, false);

    assert.equal(r2Requests.length, requestsBefore, "a refused upload makes no R2 request");
    const listed = await listRecordFiles(clientA, tenantA, { kind: "contact", id: contactA });
    assert.equal(listed.ok, true);
    assert.deepEqual(listed.data, []);

    assert.equal(validateInvoiceFile({ name: "x.pdf", size: 10, type: "text/plain" }).ok, false);
    assert.equal(validateInvoiceFile({ name: "x.csv", size: 10, type: "text/csv" }).ok, true);
  });

  test("another business cannot list, link, download or remove the file", async () => {
    const file = new File(["secret contract"], "Secret.pdf", { type: "application/pdf" });
    const added = await addRecordFile(service, tenantA, { kind: "contact", id: contactA }, ownerA.userId, file);
    assert.equal(added.ok, true, added.ok ? "" : added.error);
    if (!added.ok) return;
    const fileId = added.data.id;

    const listB = await listRecordFiles(clientB, tenantB, { kind: "contact", id: contactA });
    assert.equal(listB.ok, true);
    assert.deepEqual(listB.data, [], "the other business lists no file");

    const direct = await clientB.from("record_files").select("id").eq("id", fileId);
    assert.deepEqual(direct.data, [], "the other business reads no row");

    const linkB = await createRecordFileLink(clientB, tenantB, fileId);
    assert.equal(linkB.ok, true);
    if (linkB.ok) assert.equal(linkB.data, null);

    routeSession = sessionFor(tenantB, ownerB.userId, "client_admin");
    routeUserClient = clientB;
    const routeB = await route.GET(new Request(`http://localhost/files/${fileId}`), {
      params: Promise.resolve({ fileId }),
    });
    assert.equal(routeB.status, 404);
    assert.equal(routeB.headers.get("location"), null);

    routeSession = { ok: false, error: new Error("no session") };
    routeUserClient = null;
    const outsider = await route.GET(new Request(`http://localhost/files/${fileId}`), {
      params: Promise.resolve({ fileId }),
    });
    assert.equal(outsider.status, 404, "a person outside the business gets nothing");

    const removeB = await removeRecordFile(service, tenantB, fileId);
    assert.equal(removeB.ok, false);
    if (!removeB.ok) assert.equal(removeB.error, RECORD_FILE.fileNotFound);

    const still = await service.from("record_files").select("id").eq("id", fileId).maybeSingle();
    assert.ok(still.data, "the file row is still there");

    routeSession = sessionFor(tenantA, ownerA.userId, "client_admin");
    routeUserClient = clientA;
    const routeA = await route.GET(new Request(`http://localhost/files/${fileId}`), {
      params: Promise.resolve({ fileId }),
    });
    assert.equal(routeA.status, 302, "the owning business still gets a signed link");
  });

  test("the block shows no files yet, then name, size, uploader, time and a checked download", async () => {
    const target = { kind: "contact", id: contactA };
    const empty = renderToStaticMarkup(
      createElement(RecordFiles, { target, files: [], canWrite: true, storageReady: true }),
    );
    assert.match(empty, /No files yet\./);
    assert.match(empty, /Add file/);
    assert.match(empty, /You can add PDF, PNG, JPEG and CSV files up to 10 MB each\./);

    const file = {
      id: "11111111-1111-4111-8111-111111111111",
      name: "Signed contract.pdf",
      sizeBytes: 2048,
      mimeType: "application/pdf",
      addedBy: ownerA.userId,
      addedByName: "Owner a-owner",
      createdAt: "2026-12-20T04:00:00.000Z",
      addedOn: "2026-12-20",
    };
    const html = renderToStaticMarkup(
      createElement(RecordFiles, { target, files: [file], canWrite: true, storageReady: true }),
    );
    assert.match(html, /Signed contract\.pdf/);
    assert.match(html, /2 KB/);
    assert.match(html, /Owner a-owner/);
    assert.match(html, new RegExp(`href="/files/${file.id}"`));
    assert.match(html, /Download/);
    assert.match(html, /Remove/);
    assert.match(html, /Add file/);

    const member = renderToStaticMarkup(
      createElement(RecordFiles, { target, files: [file], canWrite: false, storageReady: true }),
    );
    assert.match(member, /Download/);
    assert.doesNotMatch(member, /Add file|Remove/, "a Member sees no add or remove press");

    const noStorage = renderToStaticMarkup(
      createElement(RecordFiles, { target, files: [file], canWrite: true, storageReady: false }),
    );
    assert.ok(noStorage.includes(RECORD_FILE.notConfigured));
    assert.doesNotMatch(noStorage, /Download|Remove|Add file/);

    for (const path of ["app/(client)/contacts/[id]/page.tsx", "app/(client)/companies/[id]/page.tsx"]) {
      const source = readFileSync(path, "utf8");
      assert.match(source, /RecordFiles/);
      assert.match(source, /listRecordFiles/);
      assert.match(source, /isFileStorageConfigured\(\)/);
    }
    const migration = readFileSync("supabase/migrations/20261220030000_record_files.sql", "utf8");
    assert.match(migration, /create table if not exists public\.record_files/);
    assert.match(migration, /enable row level security/);
    assert.match(migration, /app_current_tenant_id\(\)/);
  });
}
