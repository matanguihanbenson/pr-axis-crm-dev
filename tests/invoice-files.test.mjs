import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createClient } from "@supabase/supabase-js";

/**
 * Invoice files on Cloudflare R2. A business can add PDF, PNG, JPEG and CSV
 * files up to 10 MB, list them, get a five-minute signed link and remove them
 * with the stored object. Wrong types and oversized files store nothing.
 * Another business cannot list, link, remove or forge a key. A missing R2 key
 * shows a plain line, and rows from the old Supabase bucket show unavailable.
 * The public invoice link shows no files.
 */

let routeSession = null;
let routeUserClient = null;

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.log("SKIP invoice-files test: Supabase environment is not set.");
} else {
  mock.module("server-only", () => ({}));
  mock.module("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));
  mock.module("@/lib/auth/session", () => ({ getClientSession: async () => routeSession }));
  mock.module("@/lib/supabase/server", () => ({ getServerSupabase: async () => routeUserClient }));
  mock.module("@/lib/supabase/admin", () => ({ getAdminSupabase: () => service }));
  mock.module("next/navigation", () => ({ useRouter: () => ({ refresh() {} }) }));
  mock.module("@/components/shared/useToast", () => ({
    useToast: () => ({ success() {}, error() {}, show() {} }),
  }));
  mock.module("@/app/(client)/invoices/actions", () => ({
    addInvoiceFilesAction: async () => ({ error: null }),
    removeInvoiceFileAction: async () => ({ error: null }),
  }));

  const {
    addCustomerInvoiceFiles,
    createCustomerInvoiceFileLink,
    findCustomerInvoiceFile,
    listCustomerInvoiceFiles,
    removeCustomerInvoiceFile,
  } = await import("@/lib/db/customer-invoice-files");
  const {
    buildTenantFileKey,
    createSignedTenantFileUrl,
    deleteTenantFileObject,
    isFileStorageConfigured,
    isTenantFileKey,
    missingFileStorageVars,
    FILE_SIGNED_URL_TTL_SECONDS,
  } = await import("@/lib/file-storage");
  const {
    formatFileSize,
    INVOICE_FILE,
    INVOICE_FILE_MAX_BYTES,
    validateInvoiceFile,
  } = await import("@/lib/invoice-files");
  const { getCustomerInvoiceByToken } = await import("@/lib/db/customer-invoice-links");
  const { invoiceSheet } = await import("@/lib/invoice-sheet");
  const { InvoiceSheetView } = await import("@/components/invoice/InvoiceSheetView");
  const { InvoiceFiles } = await import("@/components/client/invoices/InvoiceFiles");
  const route = await import("@/app/(client)/invoices/files/[fileId]/route");

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const R2_ACCOUNT_ID = "qa-account";
  const R2_BUCKET = "qa-invoice-files";
  const R2_ORIGIN = `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;
  const R2_ENV = [
    "R2_ACCOUNT_ID",
    "R2_ACCESS_KEY_ID",
    "R2_SECRET_ACCESS_KEY",
    "R2_BUCKET_NAME",
  ];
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
    assert.equal(segments[0], R2_BUCKET);
    const key = segments.slice(1).join("/");
    const method = request.method.toUpperCase();
    const body = method === "PUT" ? new Uint8Array(await request.arrayBuffer()) : undefined;
    r2Requests.push({ method, key, url: request.url, headers: request.headers, body });
    if (method === "PUT") {
      r2Objects.set(key, {
        bytes: body ?? new Uint8Array(),
        contentType: request.headers.get("content-type") ?? "application/octet-stream",
      });
      return new Response(null, { status: 200 });
    }
    if (method === "DELETE") {
      r2Objects.delete(key);
      return new Response(null, { status: 204 });
    }
    if (method === "GET") {
      if (!parsed.searchParams.has("X-Amz-Signature")) {
        return new Response("Forbidden", { status: 403 });
      }
      const object = r2Objects.get(key);
      if (!object) return new Response("Not found", { status: 404 });
      return new Response(object.bytes, {
        status: 200,
        headers: { "content-type": object.contentType },
      });
    }
    return new Response("Method not allowed", { status: 405 });
  }

  function setR2Env() {
    process.env.R2_ACCOUNT_ID = R2_ACCOUNT_ID;
    process.env.R2_ACCESS_KEY_ID = "qa-access-key";
    process.env.R2_SECRET_ACCESS_KEY = "qa-secret-key";
    process.env.R2_BUCKET_NAME = R2_BUCKET;
  }

  function restoreR2Env() {
    for (const name of R2_ENV) {
      if (originalR2[name] === undefined) delete process.env[name];
      else process.env[name] = originalR2[name];
    }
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
  let invoiceFlow;
  let invoiceValidation;
  let invoiceForeign;
  let invoicePublic;
  let invoiceLegacy;

  async function makeTenant(label) {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Invoice QA ${label} ${stamp}`,
        slug: `invoice-files-qa-${label}-${stamp}`,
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
    const email = `invoice-files-${label}-${stamp}@example.com`;
    const password = `InvoiceFiles-${stamp}`;
    const created = await service.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    assert.equal(created.error, null, String(created.error));
    users.push(created.data.user.id);
    const member = await service.from("tenant_members").insert({
      tenant_id: tenantId,
      user_id: created.data.user.id,
      role,
    });
    assert.equal(member.error, null, String(member.error));
    const profile = await service
      .from("profiles")
      .update({ tenant_id: tenantId, active_tenant_id: tenantId })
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

  async function makeInvoice(tenantId, number, options = {}) {
    const token = options.token ?? null;
    const state = token ? "sent" : "draft";
    const { data, error } = await service
      .from("customer_invoices")
      .insert({
        tenant_id: tenantId,
        number,
        issue_date: "2026-12-01",
        due_date: "2026-12-15",
        currency: "USD",
        state,
        total_cents: 10000,
        sent_at: state === "sent" ? "2026-12-01T00:00:00Z" : null,
        token,
      })
      .select("id, token")
      .single();
    assert.equal(error, null, String(error));
    return data;
  }

  function sessionFor(tenantId, userId, role) {
    return {
      ok: true,
      data: {
        userId,
        role,
        tenant: { id: tenantId, status: "active" },
      },
    };
  }

  beforeAll(async () => {
    realFetch = globalThis.fetch.bind(globalThis);
    globalThis.fetch = async (input, init) => {
      const target =
        typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (target.startsWith(R2_ORIGIN)) {
        const request = input instanceof Request ? input : new Request(input, init);
        return fakeR2(request);
      }
      return realFetch(input, init);
    };
    setR2Env();

    tenantA = await makeTenant("a");
    tenantB = await makeTenant("b");
    ownerA = await makeUser(tenantA, "owner-a");
    memberA = await makeUser(tenantA, "member-a", "client_user");
    ownerB = await makeUser(tenantB, "owner-b");
    clientA = ownerA.client;
    memberClient = memberA.client;
    clientB = ownerB.client;

    invoiceFlow = await makeInvoice(tenantA, `FILE-FLOW-${stamp}`);
    invoiceValidation = await makeInvoice(tenantA, `FILE-CHECK-${stamp}`);
    invoiceForeign = await makeInvoice(tenantA, `FILE-FOREIGN-${stamp}`);
    invoiceLegacy = await makeInvoice(tenantA, `FILE-LEGACY-${stamp}`);
    const token = `${randomUUID().replace(/-/g, "")}${randomUUID().replace(/-/g, "")}`.slice(0, 48);
    invoicePublic = await makeInvoice(tenantA, `FILE-PUBLIC-${stamp}`, { token });
  });

  afterAll(async () => {
    globalThis.fetch = realFetch;
    restoreR2Env();
    for (const client of clients) await client.auth.signOut();
    for (const id of users) await service.auth.admin.deleteUser(id);
    for (const id of tenants) await service.from("tenants").delete().eq("id", id);
  });

  test("a file can be added, listed, linked with a five-minute signed link and removed from R2", async () => {
    const pdfBytes = new TextEncoder().encode("%PDF-1.4\nproposal bytes\n");
    const csvBytes = new TextEncoder().encode("item,total\nWork,100\n");
    const pdf = new File([pdfBytes], `Proposal ${stamp}.pdf`, { type: "application/pdf" });
    const csv = new File([csvBytes], `Report-${stamp}.csv`, { type: "text/csv" });

    const added = await addCustomerInvoiceFiles(
      service,
      tenantA,
      invoiceFlow.id,
      ownerA.userId,
      [pdf, csv],
    );
    assert.equal(added.ok, true, added.ok ? "" : added.error);
    if (!added.ok) return;
    assert.equal(added.data.length, 2);
    assert.deepEqual(
      added.data.map((file) => file.name).sort(),
      [pdf.name, csv.name].sort(),
    );
    assert.equal(added.data.every((file) => file.storageBackend === "r2"), true);
    const pdfRow = added.data.find((file) => file.name === pdf.name);
    const csvRow = added.data.find((file) => file.name === csv.name);
    assert.ok(pdfRow && csvRow);
    assert.equal(pdfRow.sizeBytes, pdfBytes.byteLength);
    assert.match(pdfRow.addedOn, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(formatFileSize(pdfBytes.byteLength), `${pdfBytes.byteLength} B`);
    assert.equal(formatFileSize(2048), "2 KB");
    assert.equal(formatFileSize(1536), "1.5 KB");
    assert.equal(formatFileSize(INVOICE_FILE_MAX_BYTES), "10 MB");

    const listed = await listCustomerInvoiceFiles(clientA, tenantA, invoiceFlow.id);
    assert.equal(listed.ok, true, listed.ok ? "" : JSON.stringify(listed.error));
    if (listed.ok) {
      assert.equal(listed.data.length, 2);
      assert.equal(listed.data.every((file) => file.storageBackend === "r2"), true);
      assert.match(listed.data[0].addedOn, /^\d{4}-\d{2}-\d{2}$/, "the added day is listed");
    }

    const memberList = await listCustomerInvoiceFiles(memberClient, tenantA, invoiceFlow.id);
    assert.equal(memberList.ok, true, memberList.ok ? "" : JSON.stringify(memberList.error));
    if (memberList.ok) {
      assert.equal(memberList.data.length, 2, "a Member sees files on the invoice");
    }

    const { data: storedRows, error: storedError } = await service
      .from("customer_invoice_files")
      .select("id, storage_path, storage_backend")
      .eq("invoice_id", invoiceFlow.id);
    assert.equal(storedError, null, String(storedError));
    const storedPdf = storedRows.find((row) => row.id === pdfRow.id);
    assert.ok(storedPdf);
    assert.equal(storedPdf.storage_backend, "r2");
    assert.match(
      storedPdf.storage_path,
      new RegExp(`^${tenantA}/${invoiceFlow.id}/[0-9a-f-]{36}$`),
      "the key is business, invoice, then a random id",
    );
    assert.equal(storedPdf.storage_path, buildTenantFileKey(tenantA, invoiceFlow.id, pdfRow.id));
    assert.equal(isTenantFileKey(tenantA, storedPdf.storage_path), true);
    assert.equal(
      r2Objects.get(storedPdf.storage_path)?.bytes.byteLength,
      pdfBytes.byteLength,
      "the uploaded bytes are in R2 under the generated key",
    );
    assert.equal(
      r2Requests.some(
        (request) =>
          request.method === "PUT" &&
          request.key === storedPdf.storage_path &&
          request.headers.get("content-type") === "application/pdf",
      ),
      true,
      "the upload is a signed PUT to the private bucket",
    );

    routeSession = sessionFor(tenantA, ownerA.userId, "client_admin");
    routeUserClient = clientA;
    const download = await route.GET(
      new Request(`http://localhost/invoices/files/${pdfRow.id}`),
      { params: Promise.resolve({ fileId: pdfRow.id }) },
    );
    assert.equal(download.status, 302);
    const location = download.headers.get("location");
    assert.ok(location, "the route returns a signed link");
    const signed = new URL(location);
    assert.equal(signed.origin, R2_ORIGIN);
    assert.equal(signed.pathname, `/${R2_BUCKET}/${storedPdf.storage_path}`);
    assert.equal(signed.searchParams.get("X-Amz-Expires"), String(FILE_SIGNED_URL_TTL_SECONDS));
    assert.equal(signed.searchParams.get("X-Amz-Expires"), "300");
    assert.equal(signed.searchParams.get("X-Amz-Algorithm"), "AWS4-HMAC-SHA256");
    assert.match(signed.searchParams.get("X-Amz-Signature") ?? "", /^[0-9a-f]{64}$/);
    assert.equal(signed.searchParams.has("public"), false, "the link is signed, not public");
    assert.equal(location.includes("supabase"), false, "the link is not a Supabase link");
    assert.equal(download.headers.get("cache-control"), "private, no-store");
    assert.equal(download.headers.get("referrer-policy"), "no-referrer");
    assert.equal(await download.text(), "");

    const fetched = await fetch(location);
    assert.equal(fetched.status, 200);
    assert.deepEqual(Array.from(new Uint8Array(await fetched.arrayBuffer())), Array.from(pdfBytes));

    routeSession = sessionFor(tenantA, memberA.userId, "client_user");
    routeUserClient = memberClient;
    const memberDownload = await route.GET(
      new Request(`http://localhost/invoices/files/${csvRow.id}`),
      { params: Promise.resolve({ fileId: csvRow.id }) },
    );
    assert.equal(memberDownload.status, 302, "a Member gets a signed link on an invoice they see");

    const link = await createCustomerInvoiceFileLink(clientA, tenantA, pdfRow.id);
    assert.equal(link.ok, true, link.ok ? "" : JSON.stringify(link.error));
    if (link.ok && link.data) {
      assert.equal(link.data.file.name, pdf.name);
      assert.equal(link.data.expiresInSeconds, 300);
      assert.equal(new URL(link.data.url).searchParams.get("X-Amz-Expires"), "300");
      assert.equal(new URL(link.data.url).searchParams.has("public"), false);
    }

    const removed = await removeCustomerInvoiceFile(service, tenantA, pdfRow.id);
    assert.equal(removed.ok, true, removed.ok ? "" : removed.error);
    if (removed.ok) assert.equal(removed.data.invoiceId, invoiceFlow.id);

    const after = await listCustomerInvoiceFiles(clientA, tenantA, invoiceFlow.id);
    assert.equal(after.ok, true);
    if (after.ok) {
      assert.deepEqual(
        after.data.map((file) => file.name),
        [csv.name],
        "only the remaining file is listed",
      );
    }
    const rowAfter = await service
      .from("customer_invoice_files")
      .select("id")
      .eq("id", pdfRow.id)
      .maybeSingle();
    assert.equal(rowAfter.error, null, String(rowAfter.error));
    assert.equal(rowAfter.data, null, "the row is removed");
    assert.equal(r2Objects.has(storedPdf.storage_path), false, "the R2 object is removed too");
    assert.equal(
      r2Requests.some(
        (request) => request.method === "DELETE" && request.key === storedPdf.storage_path,
      ),
      true,
      "removal is a signed DELETE",
    );

    routeSession = sessionFor(tenantA, ownerA.userId, "client_admin");
    routeUserClient = clientA;
    const removedDownload = await route.GET(
      new Request(`http://localhost/invoices/files/${pdfRow.id}`),
      { params: Promise.resolve({ fileId: pdfRow.id }) },
    );
    assert.equal(removedDownload.status, 404, "a removed file has no signed link");
  });

  test("a wrong type and an oversized file are refused and store nothing in R2", async () => {
    const before = await listCustomerInvoiceFiles(clientA, tenantA, invoiceValidation.id);
    assert.equal(before.ok, true);
    if (before.ok) assert.deepEqual(before.data, []);
    const requestsBefore = r2Requests.length;

    const wrongType = new File(["plain text"], "notes.txt", { type: "text/plain" });
    const wrong = await addCustomerInvoiceFiles(
      service,
      tenantA,
      invoiceValidation.id,
      ownerA.userId,
      [wrongType],
    );
    assert.equal(wrong.ok, false);
    if (!wrong.ok) assert.equal(wrong.error, INVOICE_FILE.badType);

    const big = new File(
      [new Uint8Array(INVOICE_FILE_MAX_BYTES + 1)],
      "too-big.pdf",
      { type: "application/pdf" },
    );
    const oversized = await addCustomerInvoiceFiles(
      service,
      tenantA,
      invoiceValidation.id,
      ownerA.userId,
      [big],
    );
    assert.equal(oversized.ok, false);
    if (!oversized.ok) assert.equal(oversized.error, INVOICE_FILE.tooBig);

    const mixed = await addCustomerInvoiceFiles(
      service,
      tenantA,
      invoiceValidation.id,
      ownerA.userId,
      [
        new File(["ok"], "ok.pdf", { type: "application/pdf" }),
        new File(["bad"], "script.exe", { type: "application/octet-stream" }),
      ],
    );
    assert.equal(mixed.ok, false, "one bad file refuses the whole set before storing anything");
    if (!mixed.ok) assert.equal(mixed.error, INVOICE_FILE.badType);

    assert.equal(r2Requests.length, requestsBefore, "no R2 request is made for a refused upload");
    const after = await listCustomerInvoiceFiles(clientA, tenantA, invoiceValidation.id);
    assert.equal(after.ok, true);
    if (after.ok) assert.deepEqual(after.data, [], "no metadata row is stored");
    assert.equal(
      [...r2Objects.keys()].some((key) => key.startsWith(`${tenantA}/${invoiceValidation.id}/`)),
      false,
      "no R2 object is stored",
    );

    assert.equal(validateInvoiceFile({ name: "x.csv", size: 10, type: "text/csv" }).ok, true);
    assert.equal(validateInvoiceFile({ name: "x.jpg", size: 10, type: "image/jpeg" }).ok, true);
    assert.equal(validateInvoiceFile({ name: "x.png", size: 10, type: "image/png" }).ok, true);
    assert.equal(validateInvoiceFile({ name: "x.pdf", size: 10, type: "text/plain" }).ok, false);
  });

  test("another business cannot list, link, remove or forge a key, and a signed link never leaks", async () => {
    const file = new File(["secret proposal bytes"], "Secret proposal.pdf", {
      type: "application/pdf",
    });
    const added = await addCustomerInvoiceFiles(
      service,
      tenantA,
      invoiceForeign.id,
      ownerA.userId,
      [file],
    );
    assert.equal(added.ok, true, added.ok ? "" : added.error);
    if (!added.ok) return;
    const fileId = added.data[0].id;

    const { data: stored } = await service
      .from("customer_invoice_files")
      .select("storage_path")
      .eq("id", fileId)
      .single();
    const key = stored.storage_path;

    const direct = await clientB
      .from("customer_invoice_files")
      .select("id")
      .eq("id", fileId);
    assert.equal(direct.error, null, String(direct.error));
    assert.deepEqual(direct.data, [], "the other business reads no file row");

    const listB = await listCustomerInvoiceFiles(clientB, tenantB, invoiceForeign.id);
    assert.equal(listB.ok, true);
    if (listB.ok) assert.deepEqual(listB.data, [], "the other business lists no file");

    const findB = await findCustomerInvoiceFile(clientB, tenantB, fileId);
    assert.equal(findB.ok, true);
    if (findB.ok) assert.equal(findB.data, null);

    const linkB = await createCustomerInvoiceFileLink(clientB, tenantB, fileId);
    assert.equal(linkB.ok, true, "a foreign file reads as no file, not a signed link");
    if (linkB.ok) assert.equal(linkB.data, null);

    const directDelete = await clientB
      .from("customer_invoice_files")
      .delete()
      .eq("id", fileId)
      .select("id");
    assert.ok(
      directDelete.error || (directDelete.data ?? []).length === 0,
      "a client cannot delete a file row directly",
    );

    routeSession = sessionFor(tenantB, ownerB.userId, "client_admin");
    routeUserClient = clientB;
    const routeB = await route.GET(
      new Request(`http://localhost/invoices/files/${fileId}`),
      { params: Promise.resolve({ fileId }) },
    );
    assert.equal(routeB.status, 404, "the other business gets no signed link");
    assert.equal(routeB.headers.get("location"), null);
    assert.equal((await routeB.text()).includes("Secret proposal"), false);

    routeSession = { ok: false, error: new Error("no session") };
    routeUserClient = null;
    const outsider = await route.GET(
      new Request(`http://localhost/invoices/files/${fileId}`),
      { params: Promise.resolve({ fileId }) },
    );
    assert.equal(outsider.status, 404, "a person outside the business gets no signed link");
    assert.equal(outsider.headers.get("location"), null);

    const removeB = await removeCustomerInvoiceFile(service, tenantB, fileId);
    assert.equal(removeB.ok, false, "the other business cannot remove the file");
    if (!removeB.ok) assert.equal(removeB.error, INVOICE_FILE.fileNotFound);

    const callsBefore = r2Requests.length;
    const foreignDelete = await deleteTenantFileObject(tenantB, key);
    assert.deepEqual(foreignDelete, { ok: false, reason: "invalid_key" });
    const foreignSign = await createSignedTenantFileUrl(tenantB, key);
    assert.deepEqual(foreignSign, { ok: false, reason: "invalid_key" });
    assert.equal(isTenantFileKey(tenantA, `${tenantA}/../${tenantB}/x`), false);
    assert.deepEqual(
      await deleteTenantFileObject(tenantA, `${tenantA}/../${tenantB}/x`),
      { ok: false, reason: "invalid_key" },
    );
    assert.equal(r2Requests.length, callsBefore, "a foreign or traversing key makes no R2 call");

    const stillRow = await service
      .from("customer_invoice_files")
      .select("id")
      .eq("id", fileId)
      .maybeSingle();
    assert.equal(stillRow.error, null, String(stillRow.error));
    assert.ok(stillRow.data, "the file row is still there");
    assert.equal(r2Objects.has(key), true, "the stored object is still there");

    routeSession = sessionFor(tenantA, ownerA.userId, "client_admin");
    routeUserClient = clientA;
    const routeA = await route.GET(
      new Request(`http://localhost/invoices/files/${fileId}`),
      { params: Promise.resolve({ fileId }) },
    );
    assert.equal(routeA.status, 302, "the owning business still gets a signed link");
    const linkA = routeA.headers.get("location");
    assert.ok(linkA);
    const signedA = new URL(linkA);
    assert.equal(signedA.pathname, `/${R2_BUCKET}/${key}`, "the signed link names only this file");
    assert.equal(signedA.searchParams.get("X-Amz-Expires"), "300");
    assert.equal(signedA.searchParams.has("public"), false);
    assert.equal(linkA.includes(tenantB), false, "the signed link carries no other business");
    assert.equal(linkA.includes("supabase"), false);
    assert.equal(routeA.headers.get("location")?.includes("Secret proposal"), false);
  });

  test("a missing R2 key shows a plain line and refuses upload and signed link without calling R2", async () => {
    for (const name of R2_ENV) {
      const previous = process.env[name];
      delete process.env[name];
      try {
        assert.deepEqual(missingFileStorageVars(), [name]);
        assert.equal(isFileStorageConfigured(), false);
      } finally {
        if (previous === undefined) delete process.env[name];
        else process.env[name] = previous;
      }
    }
    assert.equal(missingFileStorageVars().length, 0);
    assert.equal(isFileStorageConfigured(), true);

    const file = new File(["kept file"], "Kept.pdf", { type: "application/pdf" });
    const added = await addCustomerInvoiceFiles(
      service,
      tenantA,
      invoiceValidation.id,
      ownerA.userId,
      [file],
    );
    assert.equal(added.ok, true, added.ok ? "" : added.error);
    if (!added.ok) return;
    const fileId = added.data[0].id;

    const saved = Object.fromEntries(R2_ENV.map((name) => [name, process.env[name]]));
    for (const name of R2_ENV) delete process.env[name];
    try {
      const callsBefore = r2Requests.length;
      const upload = await addCustomerInvoiceFiles(
        service,
        tenantA,
        invoiceValidation.id,
        ownerA.userId,
        [new File(["another"], "Another.pdf", { type: "application/pdf" })],
      );
      assert.equal(upload.ok, false);
      if (!upload.ok) assert.equal(upload.error, INVOICE_FILE.notConfigured);
      assert.equal(r2Requests.length, callsBefore, "a missing key makes no R2 call");

      const link = await createCustomerInvoiceFileLink(clientA, tenantA, fileId);
      assert.equal(link.ok, false);
      if (!link.ok) assert.equal(link.error, INVOICE_FILE.notConfigured);

      routeSession = sessionFor(tenantA, ownerA.userId, "client_admin");
      routeUserClient = clientA;
      const routeNoKeys = await route.GET(
        new Request(`http://localhost/invoices/files/${fileId}`),
        { params: Promise.resolve({ fileId }) },
      );
      assert.equal(routeNoKeys.status, 404);
      assert.equal(routeNoKeys.headers.get("location"), null);

      const html = renderToStaticMarkup(
        createElement(InvoiceFiles, {
          invoiceId: invoiceValidation.id,
          files: added.data,
          canWrite: true,
          storageReady: false,
        }),
      );
      assert.ok(html.includes(INVOICE_FILE.notConfigured));
      assert.match(html, /File storage is not set up yet\. Add the storage keys and try again\./);
      assert.doesNotMatch(html, /Add files|Download|Remove/);
    } finally {
      for (const name of R2_ENV) {
        if (saved[name] === undefined) delete process.env[name];
        else process.env[name] = saved[name];
      }
    }

    const pageSource = readFileSync("app/(client)/invoices/[id]/page.tsx", "utf8");
    assert.match(pageSource, /isFileStorageConfigured/);
    assert.match(pageSource, /storageReady=\{isFileStorageConfigured\(\)\}/);
  });

  test("a row from the old Supabase storage lists with a plain unavailable line and no link", async () => {
    const legacyId = randomUUID();
    const legacyPath = `${tenantA}/${invoiceLegacy.id}/${randomUUID()}-old.pdf`;
    const inserted = await service.from("customer_invoice_files").insert({
      id: legacyId,
      tenant_id: tenantA,
      invoice_id: invoiceLegacy.id,
      storage_path: legacyPath,
      storage_backend: "supabase",
      name: "Old storage.pdf",
      size_bytes: 123,
      mime_type: "application/pdf",
      added_by: ownerA.userId,
    });
    assert.equal(inserted.error, null, String(inserted.error));

    const listed = await listCustomerInvoiceFiles(clientA, tenantA, invoiceLegacy.id);
    assert.equal(listed.ok, true, listed.ok ? "" : JSON.stringify(listed.error));
    if (!listed.ok) return;
    assert.equal(listed.data.length, 1);
    assert.equal(listed.data[0].storageBackend, "supabase");

    const link = await createCustomerInvoiceFileLink(clientA, tenantA, legacyId);
    assert.equal(link.ok, true);
    if (link.ok) assert.equal(link.data, null, "an old-storage row has no signed link");

    routeSession = sessionFor(tenantA, ownerA.userId, "client_admin");
    routeUserClient = clientA;
    const routeLegacy = await route.GET(
      new Request(`http://localhost/invoices/files/${legacyId}`),
      { params: Promise.resolve({ fileId: legacyId }) },
    );
    assert.equal(routeLegacy.status, 404);
    assert.equal(routeLegacy.headers.get("location"), null);

    const removed = await removeCustomerInvoiceFile(service, tenantA, legacyId);
    assert.equal(removed.ok, false);
    if (!removed.ok) assert.equal(removed.error, INVOICE_FILE.unavailable);

    const html = renderToStaticMarkup(
      createElement(InvoiceFiles, {
        invoiceId: invoiceLegacy.id,
        files: listed.data,
        canWrite: true,
        storageReady: true,
      }),
    );
    assert.match(html, /Old storage\.pdf/);
    assert.ok(html.includes(INVOICE_FILE.unavailable));
    assert.doesNotMatch(html, new RegExp(`href="/invoices/files/${legacyId}"`));
    assert.doesNotMatch(html, /Download|Remove/);
  });

  test("the public invoice link lists and serves no files", async () => {
    const file = new File(["proposal for the customer"], "Public proposal.pdf", {
      type: "application/pdf",
    });
    const added = await addCustomerInvoiceFiles(
      service,
      tenantA,
      invoicePublic.id,
      ownerA.userId,
      [file],
    );
    assert.equal(added.ok, true, added.ok ? "" : added.error);

    const view = await getCustomerInvoiceByToken(service, invoicePublic.token);
    assert.equal(view.ok, true, view.ok ? "" : JSON.stringify(view.error));
    if (!view.ok) return;
    assert.equal(view.data.number, `FILE-PUBLIC-${stamp}`);
    assert.equal(JSON.stringify(view.data).includes("Public proposal.pdf"), false);

    const sheet = invoiceSheet(view.data);
    assert.ok(sheet);
    assert.equal(JSON.stringify(sheet).includes("Public proposal.pdf"), false);
    const html = renderToStaticMarkup(createElement(InvoiceSheetView, { sheet }));
    assert.equal(html.includes("Public proposal.pdf"), false);
    assert.doesNotMatch(html, /Files|Download|invoice-files/i);

    const pageSource = readFileSync("app/i/[token]/page.tsx", "utf8");
    const sheetSource = readFileSync("lib/invoice-sheet.ts", "utf8");
    for (const source of [pageSource, sheetSource]) {
      assert.doesNotMatch(
        source,
        /invoice-files|customer_invoice_files|InvoiceFiles|invoiceFile|attachment/i,
        "the public invoice views do not read attachments",
      );
    }
  });

  test("the invoice page lists name, size, added day, download and remove, and Members get no write presses", async () => {
    const file = {
      id: "11111111-1111-4111-8111-111111111111",
      invoiceId: invoiceFlow.id,
      name: "Proposal.pdf",
      sizeBytes: 2048,
      mimeType: "application/pdf",
      addedOn: "2026-12-15",
      createdAt: "2026-12-15T04:00:00.000Z",
      storageBackend: "r2",
    };

    const ownerHtml = renderToStaticMarkup(
      createElement(InvoiceFiles, {
        invoiceId: invoiceFlow.id,
        files: [file],
        canWrite: true,
        storageReady: true,
      }),
    );
    assert.match(ownerHtml, /Proposal\.pdf/);
    assert.match(ownerHtml, /2 KB/);
    assert.match(ownerHtml, /Added Dec 15, 2026/);
    assert.match(ownerHtml, new RegExp(`href="/invoices/files/${file.id}"`));
    assert.match(ownerHtml, /Download/);
    assert.match(ownerHtml, /Remove/);
    assert.match(ownerHtml, /Add files/);
    assert.match(
      ownerHtml,
      /You can add PDF, PNG, JPEG and CSV files up to 10 MB each\./,
    );

    const memberHtml = renderToStaticMarkup(
      createElement(InvoiceFiles, {
        invoiceId: invoiceFlow.id,
        files: [file],
        canWrite: false,
        storageReady: true,
      }),
    );
    assert.match(memberHtml, /Proposal\.pdf/);
    assert.match(memberHtml, /Download/);
    assert.doesNotMatch(memberHtml, /Add files|Remove/, "a Member sees no add or remove press");

    const emptyHtml = renderToStaticMarkup(
      createElement(InvoiceFiles, {
        invoiceId: invoiceFlow.id,
        files: [],
        canWrite: true,
        storageReady: true,
      }),
    );
    assert.match(emptyHtml, /No files are on this invoice yet\./);
    assert.match(emptyHtml, /Add files/);

    const pageSource = readFileSync("app/(client)/invoices/[id]/page.tsx", "utf8");
    assert.match(pageSource, /listCustomerInvoiceFiles/);
    assert.match(pageSource, /InvoiceFiles/);
    assert.match(pageSource, /files=\{files\.data\}/);
  });
}
