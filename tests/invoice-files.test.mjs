import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createClient } from "@supabase/supabase-js";

/**
 * Invoice files. A business can add PDF, PNG, JPEG and CSV files up to 10 MB,
 * list them, download them and remove them together with the stored object.
 * A wrong type or an oversized file stores nothing. Another business cannot
 * list, download or remove the file by id or path. The public invoice link
 * shows no files.
 */

let routeSession = null;
let routeUserClient = null;
let routeAdminClient = null;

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
  mock.module("@/lib/supabase/admin", () => ({ getAdminSupabase: () => routeAdminClient }));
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
    downloadCustomerInvoiceFile,
    findCustomerInvoiceFile,
    listCustomerInvoiceFiles,
    removeCustomerInvoiceFile,
  } = await import("@/lib/db/customer-invoice-files");
  const {
    formatFileSize,
    INVOICE_FILE,
    INVOICE_FILE_BUCKET,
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
  routeAdminClient = service;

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
    const token = `${randomUUID().replace(/-/g, "")}${randomUUID().replace(/-/g, "")}`.slice(0, 48);
    invoicePublic = await makeInvoice(tenantA, `FILE-PUBLIC-${stamp}`, { token });
  });

  afterAll(async () => {
    if (service) {
      const { data } = await service
        .from("customer_invoice_files")
        .select("storage_path")
        .in("tenant_id", tenants);
      const paths = (data ?? []).map((row) => row.storage_path);
      if (paths.length > 0) {
        await service.storage.from(INVOICE_FILE_BUCKET).remove(paths);
      }
    }
    for (const client of clients) await client.auth.signOut();
    for (const id of users) await service.auth.admin.deleteUser(id);
    for (const id of tenants) await service.from("tenants").delete().eq("id", id);
  });

  test("a file can be added, listed, downloaded and removed, and removing deletes the stored object", async () => {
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
      assert.deepEqual(
        listed.data
          .map((file) => ({
            name: file.name,
            size: file.sizeBytes,
            type: file.mimeType,
          }))
          .sort((a, b) => a.name.localeCompare(b.name)),
        [
          { name: pdf.name, size: pdfBytes.byteLength, type: "application/pdf" },
          { name: csv.name, size: csvBytes.byteLength, type: "text/csv" },
        ].sort((a, b) => a.name.localeCompare(b.name)),
      );
      assert.match(listed.data[0].addedOn, /^\d{4}-\d{2}-\d{2}$/, "the added day is listed");
    }

    const memberList = await listCustomerInvoiceFiles(memberClient, tenantA, invoiceFlow.id);
    assert.equal(memberList.ok, true, memberList.ok ? "" : JSON.stringify(memberList.error));
    if (memberList.ok) {
      assert.equal(memberList.data.length, 2, "a Member sees files on the invoice");
    }

    const { data: stored } = await service
      .from("customer_invoice_files")
      .select("storage_path")
      .eq("id", pdfRow.id)
      .single();
    const path = stored.storage_path;
    assert.ok(
      path.startsWith(`${tenantA}/${invoiceFlow.id}/`),
      "the object sits under this business and invoice",
    );

    const ownObject = await clientA.storage.from(INVOICE_FILE_BUCKET).download(path);
    assert.equal(ownObject.error, null, ownObject.error?.message);
    assert.ok(ownObject.data, "the business can read its own private object");

    routeSession = sessionFor(tenantA, ownerA.userId, "client_admin");
    routeUserClient = clientA;
    const download = await route.GET(
      new Request(`http://localhost/invoices/files/${pdfRow.id}`),
      { params: Promise.resolve({ fileId: pdfRow.id }) },
    );
    assert.equal(download.status, 200);
    assert.equal(download.headers.get("content-type"), "application/pdf");
    assert.match(download.headers.get("content-disposition") ?? "", /^attachment;/);
    assert.match(download.headers.get("content-disposition") ?? "", /Proposal/);
    assert.equal(download.headers.get("cache-control"), "private, no-store");
    const body = new Uint8Array(await download.arrayBuffer());
    assert.deepEqual(Array.from(body), Array.from(pdfBytes));

    routeSession = sessionFor(tenantA, memberA.userId, "client_user");
    routeUserClient = memberClient;
    const memberDownload = await route.GET(
      new Request(`http://localhost/invoices/files/${csvRow.id}`),
      { params: Promise.resolve({ fileId: csvRow.id }) },
    );
    assert.equal(memberDownload.status, 200, "a Member can download a file on an invoice they see");

    const libDownload = await downloadCustomerInvoiceFile(
      clientA,
      service,
      tenantA,
      pdfRow.id,
    );
    assert.equal(libDownload.ok, true, libDownload.ok ? "" : JSON.stringify(libDownload.error));
    if (libDownload.ok && libDownload.data) {
      assert.equal(libDownload.data.file.name, pdf.name);
      assert.equal(libDownload.data.bytes.byteLength, pdfBytes.byteLength);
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
    const objectAfter = await service.storage.from(INVOICE_FILE_BUCKET).download(path);
    assert.ok(objectAfter.error || !objectAfter.data, "the stored object is removed too");

    routeSession = sessionFor(tenantA, ownerA.userId, "client_admin");
    routeUserClient = clientA;
    const removedDownload = await route.GET(
      new Request(`http://localhost/invoices/files/${pdfRow.id}`),
      { params: Promise.resolve({ fileId: pdfRow.id }) },
    );
    assert.equal(removedDownload.status, 404, "a removed file has no download");
  });

  test("a wrong type and an oversized file are refused and store nothing", async () => {
    const before = await listCustomerInvoiceFiles(clientA, tenantA, invoiceValidation.id);
    assert.equal(before.ok, true);
    if (before.ok) assert.deepEqual(before.data, []);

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

    const after = await listCustomerInvoiceFiles(clientA, tenantA, invoiceValidation.id);
    assert.equal(after.ok, true);
    if (after.ok) assert.deepEqual(after.data, [], "no metadata row is stored");
    const objects = await service.storage
      .from(INVOICE_FILE_BUCKET)
      .list(`${tenantA}/${invoiceValidation.id}`);
    assert.equal(objects.error, null, String(objects.error));
    assert.equal((objects.data ?? []).length, 0, "no bucket object is stored");

    assert.equal(validateInvoiceFile({ name: "x.csv", size: 10, type: "text/csv" }).ok, true);
    assert.equal(validateInvoiceFile({ name: "x.jpg", size: 10, type: "image/jpeg" }).ok, true);
    assert.equal(validateInvoiceFile({ name: "x.png", size: 10, type: "image/png" }).ok, true);
    assert.equal(validateInvoiceFile({ name: "x.pdf", size: 10, type: "text/plain" }).ok, false);
  });

  test("another business cannot list, download or remove a file even with its id and path", async () => {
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
    const path = stored.storage_path;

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

    const directDelete = await clientB
      .from("customer_invoice_files")
      .delete()
      .eq("id", fileId)
      .select("id");
    assert.ok(
      directDelete.error || (directDelete.data ?? []).length === 0,
      "a client cannot delete a file row directly",
    );

    const storageB = await clientB.storage.from(INVOICE_FILE_BUCKET).download(path);
    assert.ok(
      storageB.error || !storageB.data,
      "the other business cannot download the stored object directly",
    );

    const libDownloadB = await downloadCustomerInvoiceFile(
      clientB,
      service,
      tenantB,
      fileId,
    );
    assert.equal(libDownloadB.ok, true);
    if (libDownloadB.ok) assert.equal(libDownloadB.data, null);

    routeSession = sessionFor(tenantB, ownerB.userId, "client_admin");
    routeUserClient = clientB;
    const routeB = await route.GET(
      new Request(`http://localhost/invoices/files/${fileId}`),
      { params: Promise.resolve({ fileId }) },
    );
    assert.equal(routeB.status, 404, "the other business gets no file by address");
    const routeBody = await routeB.text();
    assert.equal(routeBody.includes("Secret proposal"), false);

    routeSession = { ok: false, error: new Error("no session") };
    routeUserClient = null;
    const outsider = await route.GET(
      new Request(`http://localhost/invoices/files/${fileId}`),
      { params: Promise.resolve({ fileId }) },
    );
    assert.equal(outsider.status, 404, "a person outside the business gets no file");

    const removeB = await removeCustomerInvoiceFile(service, tenantB, fileId);
    assert.equal(removeB.ok, false, "the other business cannot remove the file");
    if (!removeB.ok) assert.equal(removeB.error, INVOICE_FILE.fileNotFound);

    const stillRow = await service
      .from("customer_invoice_files")
      .select("id")
      .eq("id", fileId)
      .maybeSingle();
    assert.equal(stillRow.error, null, String(stillRow.error));
    assert.ok(stillRow.data, "the file row is still there");
    const stillObject = await service.storage.from(INVOICE_FILE_BUCKET).download(path);
    assert.equal(stillObject.error, null, stillObject.error?.message);
    assert.ok(stillObject.data, "the stored object is still there");

    routeSession = sessionFor(tenantA, ownerA.userId, "client_admin");
    routeUserClient = clientA;
    const routeA = await route.GET(
      new Request(`http://localhost/invoices/files/${fileId}`),
      { params: Promise.resolve({ fileId }) },
    );
    assert.equal(routeA.status, 200, "the owning business still downloads its file");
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
    };

    const ownerHtml = renderToStaticMarkup(
      createElement(InvoiceFiles, {
        invoiceId: invoiceFlow.id,
        files: [file],
        canWrite: true,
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
