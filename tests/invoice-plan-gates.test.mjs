import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createClient } from "@supabase/supabase-js";

/**
 * Invoice plan gates and scheduler. A Starter business over its file storage
 * ceiling gets the refusal line, uploads nothing and keeps existing files
 * downloadable and removable. A Starter invoice still sends with a plain link
 * and no PDF, and the invoice page says so. Vercel Cron can call the reminder
 * route with its bearer secret while other callers are refused. The shared
 * plan line is placed on the invoice list and in the invoice Files section.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.log("SKIP invoice plan gates test: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));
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
  removeCustomerInvoiceFile,
} = await import("@/lib/db/customer-invoice-files");
const { sendInvoiceToCustomer } = await import("@/app/(client)/invoices/send");
const { sendCustomerInvoiceReminder } = await import("@/lib/invoice-reminder-send");
const { INVOICE_SEND } = await import("@/lib/invoice-words");
const { createTestProvider } = await import("@/lib/mail/providers/test");
const { InvoiceFiles } = await import("@/components/client/invoices/InvoiceFiles");
const reminderRoute = await import("@/app/api/cron/invoice-reminders/route");

const service = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const stamp = Date.now();
const NOW = new Date("2026-12-15T04:00:00Z");
const MB = 1024 * 1024;
const MAX_FILE_BYTES = 10 * MB;
const tenMegabytes = 10 * MB;
const oneByteUnder = tenMegabytes - 1;

const MAIL_SETTINGS = [
  "mail_minute_limit",
  "mail_tenant_day_limit",
  "mail_plan_day_starter",
  "mail_plan_day_crm_system",
  "mail_plan_day_full_automate",
  "mail_global_day_limit",
  "mail_cost_micros",
  "mail_warn_percent",
  "mail_global_paused",
];
const mailDefaults = {
  mail_minute_limit: "200",
  mail_tenant_day_limit: "100",
  mail_plan_day_starter: "50",
  mail_plan_day_crm_system: "50",
  mail_plan_day_full_automate: "500",
  mail_global_day_limit: "1000",
  mail_cost_micros: "250",
  mail_warn_percent: "80",
  mail_global_paused: "false",
};
const savedSettings = new Map();
const tenants = [];

const R2_ACCOUNT_ID = "qa-plan-gates";
const R2_BUCKET = "qa-plan-gates-files";
const R2_ORIGIN = `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;
const R2_ENV = [
  "R2_ACCOUNT_ID",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "R2_BUCKET_NAME",
];
const originalR2 = Object.fromEntries(R2_ENV.map((name) => [name, process.env[name]]));
const originalCronSecret = process.env.CRON_SECRET;
const originalHealthKey = process.env.HEALTH_ALERT_KEY;
const originalPlatformFrom = process.env.PLATFORM_EMAIL_FROM;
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
  r2Requests.push({ method, key });
  if (method === "PUT") {
    r2Objects.set(key, body ?? new Uint8Array());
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
    return new Response(object, { status: 200 });
  }
  return new Response("Method not allowed", { status: 405 });
}

async function makeTenant(label, plan) {
  const { data, error } = await service
    .from("tenants")
    .insert({
      business_name: `Plan Gates QA ${label} ${stamp}`,
      slug: `plan-gates-qa-${label}-${stamp}`,
      status: "active",
      plan,
      provider: "plivo",
      a2p_status: "not_required",
      timezone: "UTC",
      currency_code: "USD",
    })
    .select("id, business_name")
    .single();
  assert.equal(error, null, String(error));
  tenants.push(data.id);
  return data;
}

async function makeContact(tenantId) {
  const { data, error } = await service
    .from("contacts")
    .insert({
      tenant_id: tenantId,
      name: "Starter Buyer",
      phone: `+1679${String(stamp).slice(-6)}`,
      email: `starter-buyer-${stamp}@example.com`,
      source: "manual",
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  return data.id;
}

async function makeInvoice(tenantId, contactId, number, options = {}) {
  const { data, error } = await service
    .from("customer_invoices")
    .insert({
      tenant_id: tenantId,
      number,
      contact_id: contactId,
      issue_date: options.issueDate ?? "2026-12-01",
      due_date: options.dueDate ?? "2026-12-15",
      currency: "USD",
      state: options.state ?? "draft",
      total_cents: options.totalCents ?? 10000,
      sent_at: options.state === "sent" ? "2026-12-01T00:00:00Z" : null,
      token: options.token ?? null,
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  return data.id;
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
  process.env.R2_ACCOUNT_ID = R2_ACCOUNT_ID;
  process.env.R2_ACCESS_KEY_ID = "qa-access-key";
  process.env.R2_SECRET_ACCESS_KEY = "qa-secret-key";
  process.env.R2_BUCKET_NAME = R2_BUCKET;

  const { data: settings } = await service
    .from("system_settings")
    .select("key, value")
    .in("key", MAIL_SETTINGS);
  for (const row of settings ?? []) savedSettings.set(row.key, row.value);
  for (const [key, value] of Object.entries(mailDefaults)) {
    const saved = await service.from("system_settings").upsert({ key, value }, { onConflict: "key" });
    assert.equal(saved.error, null, String(saved.error));
  }
});

afterAll(async () => {
  globalThis.fetch = realFetch;
  for (const name of R2_ENV) {
    if (originalR2[name] === undefined) delete process.env[name];
    else process.env[name] = originalR2[name];
  }
  for (const id of tenants) await service.from("tenants").delete().eq("id", id);
  for (const [key, value] of savedSettings) {
    if (value === null) await service.from("system_settings").delete().eq("key", key);
    else await service.from("system_settings").upsert({ key, value }, { onConflict: "key" });
  }
});

test("a Starter file upload over the ceiling refuses, uploads nothing, and keeps existing files usable", async () => {
  const tenant = await makeTenant("files", "starter");
  const contactId = await makeContact(tenant.id);
  const invoiceId = await makeInvoice(tenant.id, contactId, `FILES-${stamp}`);

  const existing = await addCustomerInvoiceFiles(
    service,
    tenant.id,
    invoiceId,
    null,
    [new File(["x"], "Kept.pdf", { type: "application/pdf" })],
  );
  assert.equal(existing.ok, true, existing.ok ? "" : existing.error);
  if (!existing.ok) return;
  const existingId = existing.data[0].id;
  const existingPath = `${tenant.id}/${invoiceId}/${existingId}`;
  assert.ok(r2Objects.has(existingPath), "the first file uploaded to R2");

  const extraRows = Array.from({ length: 10 }, (_, index) => ({
    tenant_id: tenant.id,
    invoice_id: invoiceId,
    storage_path: `usage-${tenant.id}-${index}`,
    storage_backend: "r2",
    name: `Usage ${index}.pdf`,
    size_bytes: index === 9 ? oneByteUnder : tenMegabytes,
    mime_type: "application/pdf",
    added_by: null,
  }));
  const inserted = await service.from("customer_invoice_files").insert(extraRows);
  assert.equal(inserted.error, null, String(inserted.error));

  const totalBytes = oneByteUnder + 9 * tenMegabytes + 1;
  assert.equal(totalBytes, 100 * MB, "usage is exactly at the Starter ceiling");
  const before = await service
    .from("customer_invoice_files")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", tenant.id);
  const requestsBefore = r2Requests.length;

  const refused = await addCustomerInvoiceFiles(
    service,
    tenant.id,
    invoiceId,
    null,
    [new File(["new bytes"], "Blocked.pdf", { type: "application/pdf" })],
  );
  assert.equal(refused.ok, false);
  assert.equal(
    refused.ok ? "" : refused.error,
    "You have used all 100 MB of files on Starter; upgrade to Growth for 500 MB of files.",
  );
  assert.equal(r2Requests.length, requestsBefore, "a refused upload makes no R2 request");
  const after = await service
    .from("customer_invoice_files")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", tenant.id);
  assert.equal(after.count, before.count, "a refused upload writes no row");

  const link = await createCustomerInvoiceFileLink(service, tenant.id, existingId);
  assert.equal(link.ok, true, link.ok ? "" : link.error);
  if (!link.ok || !link.data) return;
  const downloaded = await fetch(link.data.url);
  assert.equal(downloaded.status, 200);
  assert.equal(await downloaded.text(), "x", "an existing file stays downloadable");

  const removed = await removeCustomerInvoiceFile(service, tenant.id, existingId);
  assert.equal(removed.ok, true, removed.ok ? "" : removed.error);
  assert.equal(r2Objects.has(existingPath), false, "an existing file stays removable");
});

test("a Starter invoice sends the plain link without a PDF and the invoice page says so", async () => {
  const tenant = await makeTenant("send", "starter");
  const contactId = await makeContact(tenant.id);
  const invoiceId = await makeInvoice(tenant.id, contactId, `SEND-${stamp}`, {
    totalCents: 10000,
  });
  const line = await service.from("customer_invoice_lines").insert({
    tenant_id: tenant.id,
    invoice_id: invoiceId,
    description: "Starter work",
    quantity: 1,
    unit_price_cents: 10000,
    amount_cents: 10000,
    position: 0,
  });
  assert.equal(line.error, null, String(line.error));

  const provider = createTestProvider({ ok: true, providerMessageId: "starter-send" });
  const result = await sendInvoiceToCustomer(service, {
    tenant: {
      id: tenant.id,
      business_name: tenant.business_name,
      currency_code: "USD",
    },
    invoiceId,
    from: "billing@example.com",
    now: NOW,
    provider,
  });
  assert.equal(result.status, "sent", JSON.stringify(result));
  assert.equal(provider.calls.length, 1);
  const mail = provider.calls[0];
  assert.equal(mail.attachments.length, 0, "Starter sends no PDF attachment");
  assert.ok(mail.text.includes("/i/"), "the mail carries the plain invoice link");

  const { data: row } = await service
    .from("customer_invoices")
    .select("state, token, sent_at")
    .eq("id", invoiceId)
    .single();
  assert.equal(row.state, "sent");
  assert.match(row.token, /^[0-9a-f]{48}$/);
  assert.ok(row.sent_at);

  assert.equal(
    INVOICE_SEND.pdfPlanLine,
    "PDF attachments come with Growth and up. This invoice sends without the PDF.",
  );
  const pageSource = readFileSync("app/(client)/invoices/[id]/page.tsx", "utf8");
  assert.match(pageSource, /hasPlanFeature\(supabase, tenant\.id, "invoice_pdf_attachment"\)/);
  assert.match(pageSource, /INVOICE_SEND\.pdfPlanLine/);
  const sendSource = readFileSync("app/(client)/invoices/send.ts", "utf8");
  assert.match(sendSource, /planFeatureRefusal\(admin, tenantId, "invoice_pdf_attachment"\)/);
});

test("a Starter reminder also sends the plain link without a PDF attachment", async () => {
  const tenant = await makeTenant("reminder", "starter");
  const contactId = await makeContact(tenant.id);
  const token = randomUUID().replace(/-/g, "").repeat(2).slice(0, 48);
  const invoiceId = await makeInvoice(tenant.id, contactId, `REMIND-${stamp}`, {
    token,
    issueDate: "2026-11-25",
    dueDate: "2026-12-09",
    totalCents: 15000,
  });
  const line = await service.from("customer_invoice_lines").insert({
    tenant_id: tenant.id,
    invoice_id: invoiceId,
    description: "Starter overdue work",
    quantity: 1,
    unit_price_cents: 15000,
    amount_cents: 15000,
    position: 0,
  });
  assert.equal(line.error, null, String(line.error));
  const markedSent = await service
    .from("customer_invoices")
    .update({ state: "sent", sent_at: "2026-12-01T00:00:00Z" })
    .eq("id", invoiceId);
  assert.equal(markedSent.error, null, String(markedSent.error));

  const provider = createTestProvider({ ok: true, providerMessageId: "starter-reminder" });
  const result = await sendCustomerInvoiceReminder(service, {
    tenantId: tenant.id,
    invoiceId,
    day: "2026-12-15",
    from: "billing@example.com",
    now: NOW,
    provider,
  });
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(provider.calls.length, 1);
  assert.equal(provider.calls[0].attachments.length, 0, "Starter reminder sends no PDF");
  assert.ok(provider.calls[0].text.includes(`/i/${token}`));
});

test("Vercel Cron gets a daily route entry, and the route accepts only its bearer secret or the health key", async () => {
  const vercel = JSON.parse(readFileSync("vercel.json", "utf8"));
  const cron = vercel.crons.find((entry) => entry.path === "/api/cron/invoice-reminders");
  assert.ok(cron, "vercel.json schedules the invoice reminder route");
  assert.equal(cron.schedule, "20 8 * * *", "the Hobby plan runs the reminder daily at 08:20 UTC");

  const source = readFileSync("app/api/cron/invoice-reminders/route.ts", "utf8");
  assert.match(source, /export async function GET/);
  assert.match(source, /export async function POST/);
  assert.match(source, /CRON_SECRET/);
  assert.match(source, /authorization/);
  assert.match(source, /x-health-key/);
  assert.match(source, /HEALTH_ALERT_KEY/);

  process.env.CRON_SECRET = "cron-qa-secret";
  process.env.HEALTH_ALERT_KEY = "health-qa-secret";
  delete process.env.PLATFORM_EMAIL_FROM;
  try {
    const unauthorized = await reminderRoute.GET(new Request("http://localhost/api/cron/invoice-reminders"));
    assert.equal(unauthorized.status, 401);
    assert.equal((await unauthorized.json()).code, "CRM_UNAUTHORIZED");

    const spoofed = await reminderRoute.GET(
      new Request("http://localhost/api/cron/invoice-reminders", {
        headers: { "x-vercel-cron": "1", "user-agent": "vercel-cron/1.0" },
      }),
    );
    assert.equal(spoofed.status, 401, "the cron user agent alone is not a secret");

    const wrongBearer = await reminderRoute.GET(
      new Request("http://localhost/api/cron/invoice-reminders", {
        headers: { authorization: "Bearer wrong-secret" },
      }),
    );
    assert.equal(wrongBearer.status, 401);

    const vercelAuth = await reminderRoute.GET(
      new Request("http://localhost/api/cron/invoice-reminders", {
        headers: { authorization: "Bearer cron-qa-secret" },
      }),
    );
    assert.equal(vercelAuth.status, 503, "valid Vercel cron auth reaches the handler");

    const healthAuth = await reminderRoute.POST(
      new Request("http://localhost/api/cron/invoice-reminders", {
        method: "POST",
        headers: { "x-health-key": "health-qa-secret" },
      }),
    );
    assert.equal(healthAuth.status, 503, "the existing health key still reaches the handler");

    const wrongHealth = await reminderRoute.POST(
      new Request("http://localhost/api/cron/invoice-reminders", {
        method: "POST",
        headers: { "x-health-key": "wrong-health-secret" },
      }),
    );
    assert.equal(wrongHealth.status, 401);
  } finally {
    if (originalCronSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = originalCronSecret;
    if (originalHealthKey === undefined) delete process.env.HEALTH_ALERT_KEY;
    else process.env.HEALTH_ALERT_KEY = originalHealthKey;
    if (originalPlatformFrom === undefined) delete process.env.PLATFORM_EMAIL_FROM;
    else process.env.PLATFORM_EMAIL_FROM = originalPlatformFrom;
  }
});

test("the shared plan line sits on the invoice list and in the Files section", () => {
  const listSource = readFileSync("app/(client)/invoices/page.tsx", "utf8");
  assert.match(listSource, /readPlanLimitLine\(supabase, tenant\.id, "invoices_month"\)/);
  assert.match(listSource, /<PlanLimitLine line=\{invoiceLimitLine\} \/>/);

  const detailSource = readFileSync("app/(client)/invoices/[id]/page.tsx", "utf8");
  assert.match(detailSource, /readPlanLimitLine\(supabase, tenant\.id, "files_mb"\)/);
  assert.match(detailSource, /limitLine=\{fileLimitLine\}/);

  const filesSource = readFileSync("components/client/invoices/InvoiceFiles.tsx", "utf8");
  assert.match(filesSource, /PlanLimitLine/);
  assert.match(filesSource, /limitLine/);

  const html = renderToStaticMarkup(
    createElement(InvoiceFiles, {
      invoiceId: "11111111-1111-4111-8111-111111111111",
      files: [],
      canWrite: true,
      storageReady: true,
      limitLine: {
        tone: "quiet",
        text: "80 of 100 MB of files used",
        key: "files_mb",
        used: 80 * MB,
        limit: 100 * MB,
        plan: "starter",
        planLabel: "Starter",
        upgradePlan: "crm_system",
        upgradeLabel: "Upgrade",
        showUpgrade: false,
      },
    }),
  );
  assert.match(html, /80 of 100 MB of files used/);
  assert.match(html, /Files/);
});
