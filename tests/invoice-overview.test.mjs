import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));

/**
 * The complete invoice detail page: server payment history with the recorder,
 * reminder summary, source quote link, recent activity with actor and time,
 * and one action card. Pure checks run without a database; the loading, empty
 * and tenant-scope checks run when the Supabase environment is set.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

const { buildInvoiceHistory } = await import("@/lib/invoice-history");
const { InvoiceHistoryCard } = await import("@/components/client/invoices/InvoiceHistoryCard");
const { InvoiceReminders } = await import("@/components/client/invoices/InvoiceReminders");
const { INVOICE_PAYMENT } = await import("@/lib/invoice-words");
const { INVOICE_REMINDER } = await import("@/lib/invoice-reminders");
const { ARTICLES } = await import("@/lib/guides-content");
const { getInvoiceOverview } = await import("@/lib/db/invoice-overview");

function token() {
  return randomUUID().replace(/-/g, "").repeat(2);
}

test("recent activity shows created, sent, part paid, paid, reminded and cancelled with who and when", () => {
  const activity = buildInvoiceHistory({
    state: "void",
    sentAt: "2026-12-15T10:00:00.000Z",
    paidAt: null,
    voidedAt: "2026-12-18T12:00:00.000Z",
    currency: "USD",
    createdAt: "2026-12-14T09:00:00.000Z",
    totalCents: 100000,
    paidByPayments: true,
    creatorName: "Ana Cruz",
    senderName: "Ana Cruz",
    voidedByName: "Ben Reyes",
    payments: [
      {
        id: "p1",
        amountCents: 40000,
        methodWords: "Bank transfer",
        createdAt: "2026-12-16T10:00:00.000Z",
        recordedByName: "Ana Cruz",
      },
      {
        id: "p2",
        amountCents: 60000,
        methodWords: "Cash",
        createdAt: "2026-12-17T10:00:00.000Z",
        recordedByName: "Ben Reyes",
      },
    ],
    reminders: [
      {
        id: "r1",
        stage: "manual",
        sentAt: "2026-12-17T08:00:00.000Z",
        toEmail: "buyer@example.com",
        actorName: "Ana Cruz",
      },
      {
        id: "r2",
        stage: "auto_3_days",
        sentAt: "2026-12-18T08:00:00.000Z",
        toEmail: "buyer@example.com",
        actorName: "Automatic",
      },
    ],
  });

  assert.deepEqual(
    activity.map((entry) => entry.title),
    [
      "Invoice cancelled",
      "Reminder sent",
      "Invoice paid",
      "Reminder sent",
      "Part payment recorded",
      "Invoice sent",
      "Invoice created",
    ],
  );
  const cancelled = activity.find((entry) => entry.title === "Invoice cancelled");
  assert.equal(cancelled?.at, "2026-12-18T12:00:00.000Z");
  assert.match(cancelled?.detail ?? "", /Ben Reyes/);
  const part = activity.find((entry) => entry.title === "Part payment recorded");
  assert.match(part?.detail ?? "", /\$400/);
  assert.match(part?.detail ?? "", /Bank transfer/);
  assert.match(part?.detail ?? "", /Recorded by Ana Cruz/);
  const manual = activity.find((entry) => entry.key === "reminder-r1");
  assert.match(manual?.detail ?? "", /By Ana Cruz/);
  assert.match(manual?.detail ?? "", /buyer@example\.com/);
  const auto = activity.find((entry) => entry.key === "reminder-r2");
  assert.match(auto?.detail ?? "", /Automatic reminder/);
});

test("a hand-paid invoice shows one Invoice paid entry with the actor", () => {
  const activity = buildInvoiceHistory({
    state: "paid",
    sentAt: "2026-12-15T10:00:00.000Z",
    paidAt: "2026-12-18T12:00:00.000Z",
    voidedAt: null,
    currency: "USD",
    createdAt: "2026-12-14T09:00:00.000Z",
    totalCents: 50000,
    paidByPayments: false,
    creatorName: "Ana Cruz",
    senderName: "Ana Cruz",
    paidByName: "Ben Reyes",
    payments: [],
    reminders: [],
  });
  const paid = activity.filter((entry) => entry.title === "Invoice paid");
  assert.equal(paid.length, 1);
  assert.match(paid[0].detail ?? "", /Ben Reyes/);
  assert.equal(activity.some((entry) => entry.title === "Part payment recorded"), false);
});

test("the empty states read as plain lines for payments, reminders and activity", () => {
  const emptyHistory = renderToStaticMarkup(
    createElement(InvoiceHistoryCard, { entries: [], timeZone: "UTC" }),
  );
  assert.match(emptyHistory, /Recent activity/);
  assert.match(emptyHistory, /Invoice history/);
  assert.match(emptyHistory, /Nothing has happened with this invoice yet\./);
  assert.equal(INVOICE_PAYMENT.empty, "No payment is recorded yet.");

  const emptyReminders = renderToStaticMarkup(
    createElement(InvoiceReminders, {
      reminders: [],
      sentCount: 0,
      lastSentAt: null,
      timeZone: "UTC",
    }),
  );
  assert.match(
    emptyReminders,
    new RegExp(INVOICE_REMINDER.empty.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
  );
  assert.doesNotMatch(emptyReminders, /Last reminder:/);
});

test("reminders show the last send time, the last three rows and who sent each", () => {
  const html = renderToStaticMarkup(
    createElement(InvoiceReminders, {
      reminders: [
        {
          id: "r1",
          stage: "manual",
          reminderDay: "2026-12-18",
          toEmail: "buyer@example.com",
          sentAt: "2026-12-18T08:00:00.000Z",
          createdBy: null,
        },
        {
          id: "r2",
          stage: "auto_3_days",
          reminderDay: "2026-12-19",
          toEmail: "buyer@example.com",
          sentAt: "2026-12-19T08:00:00.000Z",
          createdBy: null,
        },
      ],
      sentCount: 2,
      lastSentAt: "2026-12-19T08:00:00.000Z",
      timeZone: "UTC",
    }),
  );
  assert.match(html, /Last reminder: Dec 19, 8:00 AM\./);
  assert.match(html, /Sent by hand/);
  assert.match(html, /Sent by automatic schedule/);
  assert.equal((html.match(/<li/g) ?? []).length, 2);
});

test("the page loads server overview data, shows quote link and keeps one action card", () => {
  const page = readFileSync("app/(client)/invoices/[id]/page.tsx", "utf8");
  const header = readFileSync("components/client/invoices/InvoiceHeaderCard.tsx", "utf8");
  const actions = readFileSync("components/client/invoices/InvoiceActionsCard.tsx", "utf8");
  const stateButtons = readFileSync("components/client/invoices/InvoiceStateButtons.tsx", "utf8");
  const recordButton = readFileSync(
    "components/client/invoices/InvoiceRecordPaymentButton.tsx",
    "utf8",
  );
  const reminderButton = readFileSync(
    "components/client/invoices/InvoiceReminderSendButton.tsx",
    "utf8",
  );
  const payments = readFileSync("components/client/invoices/InvoicePayments.tsx", "utf8");
  const overview = readFileSync("lib/db/invoice-overview.ts", "utf8");

  assert.match(page, /getInvoiceOverview\(\s*supabase,\s*tenant\.id,/);
  assert.match(page, /sentAt: data\.sentAt/);
  assert.match(page, /<InvoiceActionsCard/);
  assert.match(page, /<InvoicePayments[\s\S]*payments=\{overview\.data\.payments\}/);
  assert.match(page, /<InvoiceHistoryCard entries=\{overview\.data\.activity\}/);
  assert.match(page, /sentCount=\{overview\.data\.reminderSummary\.sentCount\}/);
  assert.match(page, /lastSentAt=\{overview\.data\.reminderSummary\.lastSentAt\}/);
  assert.doesNotMatch(page, /InvoiceStateButtons/, "state buttons live in the action card only");
  assert.match(header, /label="From quote"[\s\S]*href=\{quoteHref\}/);
  assert.match(header, /quoteHref = invoice\.quoteId \? `\/quotes\/\$\{invoice\.quoteId\}` : null/);

  assert.match(actions, /INVOICE_ACTIONS\.title/);
  assert.match(actions, /\{canWrite \? \(/);
  assert.match(actions, /<InvoiceStateButtons/);
  assert.match(actions, /<InvoiceRecordPaymentButton/);
  assert.match(actions, /<InvoiceReminderSendButton/);
  assert.match(actions, /\{stateWords\}/);

  for (const source of [stateButtons, recordButton, payments]) {
    assert.match(source, /type: "loading"/);
    assert.match(source, /duration: null/);
    assert.match(source, /router\.refresh\(\)/);
  }
  assert.match(reminderButton, /type: "loading"/);
  assert.match(reminderButton, /duration: null/);
  assert.match(recordButton, /variant\?: "panel" \| "row"/);
  assert.match(recordButton, /if \(variant === "row"\)/);
  assert.match(recordButton, /const dialog = \(/);
  assert.equal((recordButton.match(/<Modal/g) ?? []).length, 1, "one dialog for both presses");
  assert.match(reminderButton, /INVOICE_REMINDER\.sendingToast/);
  assert.doesNotMatch(reminderButton, /router\.refresh\(\)/);
  assert.match(payments, /INVOICE_PAYMENT\.empty/);
  assert.match(payments, /INVOICE_PAYMENT\.paymentsTitle/);
  assert.match(payments, /INVOICE_PAYMENT\.recordedBy/);
  assert.match(payments, /invoiceBalanceWords/);
  assert.match(overview, /\.eq\("tenant_id", tenantId\)/);
  assert.match(overview, /target_label", invoice\.number/);
  assert.match(overview, /from\("customer_invoices"\)/);
  assert.match(overview, /\.eq\("id", invoice\.id\)/);

  const article = ARTICLES.find(
    (entry) => entry.topic === "calendar-reviews" && entry.slug === "invoice-page",
  );
  assert.ok(article, "the invoice help article exists");
  assert.ok(article.steps.length >= 10, "the help article has numbered steps");
  assert.ok(article.labels.includes("Recent activity"));
  assert.ok(article.labels.includes("Payment history"));
  assert.ok(article.labels.includes("Recorded by"));
  assert.ok(article.labels.includes("Actions"));
  assert.ok(article.labels.includes("Last reminder:"));
  assert.ok(article.labels.includes("Send a reminder now"));
  assert.match(article.source, /InvoiceActionsCard\.tsx/);
  assert.match(article.source, /lib\/db\/invoice-overview\.ts/);
  assert.ok(article.routes.includes("/invoices/[id]"));
});

if (!url || !serviceKey) {
  test.skip("invoice overview database checks need the Supabase environment", () => {});
} else {
  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const stamp = Date.now();
  const TODAY = "2026-12-20";
  const NOW = new Date("2026-12-20T04:00:00.000Z");
  const tenantIds = [];
  const userIds = [];
  let tenantA;
  let tenantB;
  let invoiceEmpty;
  let invoiceFull;
  let invoiceOther;
  let recorderId;
  let removerId;

  async function makeTenant(label) {
    const row = await service
      .from("tenants")
      .insert({
        business_name: `Invoice overview QA ${label} ${stamp}`,
        slug: `invoice-overview-qa-${label}-${stamp}`,
        status: "active",
        plan: "crm_system",
        provider: "plivo",
        a2p_status: "not_required",
        timezone: "UTC",
        currency_code: "USD",
      })
      .select("id")
      .single();
    assert.equal(row.error, null, String(row.error));
    tenantIds.push(row.data.id);
    return row.data.id;
  }

  async function makeUser(tenantId, label, fullName) {
    const email = `invoice-overview-${label}-${stamp}@example.com`;
    const created = await service.auth.admin.createUser({
      email,
      password: `InvoiceOverview-${stamp}`,
      email_confirm: true,
    });
    assert.equal(created.error, null, String(created.error));
    userIds.push(created.data.user.id);
    const member = await service
      .from("tenant_members")
      .insert({ tenant_id: tenantId, user_id: created.data.user.id, role: "client_admin" });
    assert.equal(member.error, null, String(member.error));
    const profile = await service
      .from("profiles")
      .update({ tenant_id: tenantId, active_tenant_id: tenantId, full_name: fullName })
      .eq("id", created.data.user.id);
    assert.equal(profile.error, null, String(profile.error));
    return created.data.user.id;
  }

  async function makeInvoice(tenantId, number, input) {
    const row = await service
      .from("customer_invoices")
      .insert({
        tenant_id: tenantId,
        number,
        issue_date: "2026-12-01",
        due_date: "2026-12-15",
        currency: "USD",
        token: token(),
        ...input,
      })
      .select("id")
      .single();
    assert.equal(row.error, null, String(row.error));
    return row.data.id;
  }

  beforeAll(async () => {
    tenantA = await makeTenant("a");
    tenantB = await makeTenant("b");
    recorderId = await makeUser(tenantA, "recorder", "Ana Recorder");
    removerId = await makeUser(tenantA, "remover", "Ben Remover");

    invoiceEmpty = await makeInvoice(tenantA, `INV-OVW-${stamp}-1`, {
      state: "draft",
      total_cents: 5000,
    });
    invoiceFull = await makeInvoice(tenantA, `INV-OVW-${stamp}-2`, {
      state: "sent",
      total_cents: 10000,
      sent_at: "2026-12-10T10:00:00.000Z",
      created_at: "2026-12-01T09:00:00.000Z",
    });
    invoiceOther = await makeInvoice(tenantB, `INV-OVW-${stamp}-3`, {
      state: "sent",
      total_cents: 20000,
      sent_at: "2026-12-10T10:00:00.000Z",
    });

    const payments = await service.from("customer_invoice_payments").insert([
      {
        tenant_id: tenantA,
        invoice_id: invoiceFull,
        amount_cents: 4000,
        paid_on: "2026-12-11",
        method: "bank_transfer",
        recorded_by: recorderId,
        created_at: "2026-12-11T10:00:00.000Z",
      },
      {
        tenant_id: tenantA,
        invoice_id: invoiceFull,
        amount_cents: 3000,
        paid_on: "2026-12-12",
        method: "cash",
        recorded_by: removerId,
        created_at: "2026-12-12T10:00:00.000Z",
      },
    ]);
    assert.equal(payments.error, null, String(payments.error));

    const reminders = await service.from("customer_invoice_reminders").insert([
      {
        tenant_id: tenantA,
        invoice_id: invoiceFull,
        stage: "manual",
        reminder_day: "2026-12-18",
        to_email: "buyer@example.com",
        status: "sent",
        sent_at: "2026-12-18T08:00:00.000Z",
        created_by: recorderId,
      },
      {
        tenant_id: tenantA,
        invoice_id: invoiceFull,
        stage: "manual",
        reminder_day: "2026-12-19",
        to_email: "buyer@example.com",
        status: "sent",
        sent_at: "2026-12-19T08:00:00.000Z",
        created_by: recorderId,
      },
    ]);
    assert.equal(reminders.error, null, String(reminders.error));

    const activity = await service.from("activity_log").insert([
      {
        tenant_id: tenantA,
        actor_name: "Ana Recorder",
        action: "invoice.created",
        target_type: "invoice",
        target_label: `INV-OVW-${stamp}-2`,
        created_at: "2026-12-01T09:00:00.000Z",
      },
      {
        tenant_id: tenantA,
        actor_name: "Ben Remover",
        action: "invoice.sent",
        target_type: "invoice",
        target_label: `INV-OVW-${stamp}-2`,
        created_at: "2026-12-10T10:00:00.000Z",
      },
      {
        tenant_id: tenantB,
        actor_name: "Other Owner",
        action: "invoice.sent",
        target_type: "invoice",
        target_label: `INV-OVW-${stamp}-3`,
        created_at: "2026-12-10T10:00:00.000Z",
      },
    ]);
    assert.equal(activity.error, null, String(activity.error));
    assert.ok(NOW);
  });

  afterAll(async () => {
    for (const tenantId of tenantIds.filter(Boolean)) {
      await service.from("audit_log").delete().eq("tenant_id", tenantId);
      await service.from("tenants").delete().eq("id", tenantId);
    }
    for (const userId of userIds.filter(Boolean)) {
      await service.auth.admin.deleteUser(userId);
    }
  });

  async function loadFor(tenantId, invoiceId) {
    const { getCustomerInvoice } = await import("@/lib/db/customer-invoices");
    const { listCustomerInvoiceReminders } = await import("@/lib/db/customer-invoice-reminders");
    const detail = await getCustomerInvoice(service, tenantId, invoiceId, TODAY);
    assert.equal(detail.ok, true, JSON.stringify(detail.error?.detail ?? detail.error));
    if (!detail.ok || !detail.data) return null;
    const reminders = await listCustomerInvoiceReminders(service, tenantId, invoiceId);
    assert.equal(reminders.ok, true, JSON.stringify(reminders.error?.detail ?? reminders.error));
    if (!reminders.ok) return null;
    const overview = await getInvoiceOverview(service, tenantId, detail.data, reminders.data);
    assert.equal(overview.ok, true, JSON.stringify(overview.error?.detail ?? overview.error));
    return overview.ok ? overview.data : null;
  }

  test("loading a full invoice returns payments with recorder names, reminder summary and activity actors", async () => {
    const data = await loadFor(tenantA, invoiceFull);
    assert.ok(data);
    assert.equal(data.payments.length, 2);
    const first = data.payments.find((payment) => payment.amountCents === 4000);
    const second = data.payments.find((payment) => payment.amountCents === 3000);
    assert.equal(first?.recordedByName, "Ana Recorder");
    assert.equal(second?.recordedByName, "Ben Remover");
    assert.equal(data.reminderSummary.sentCount, 2);
    assert.equal(
      Date.parse(data.reminderSummary.lastSentAt ?? ""),
      Date.parse("2026-12-19T08:00:00.000Z"),
    );

    const titles = data.activity.map((entry) => entry.title);
    assert.ok(titles.includes("Invoice created"));
    assert.ok(titles.includes("Invoice sent"));
    assert.ok(titles.includes("Part payment recorded"));
    assert.ok(titles.includes("Reminder sent"));
    assert.match(
      data.activity.find((entry) => entry.title === "Invoice created")?.detail ?? "",
      /Ana Recorder/,
    );
    assert.match(
      data.activity.find((entry) => entry.title === "Invoice sent")?.detail ?? "",
      /Ben Remover/,
    );
    assert.match(
      data.activity.find((entry) => entry.title === "Part payment recorded")?.detail ?? "",
      /Recorded by/,
    );
    assert.equal(JSON.stringify(data).includes("Other Owner"), false, "other tenant activity stays out");
  });

  test("an invoice with no money or reminders returns empty payments, zero count and a created entry", async () => {
    const data = await loadFor(tenantA, invoiceEmpty);
    assert.ok(data);
    assert.deepEqual(data.payments, []);
    assert.deepEqual(data.reminderSummary, { sentCount: 0, lastSentAt: null });
    assert.deepEqual(
      data.activity.map((entry) => entry.title),
      ["Invoice created"],
    );
  });

  test("another tenant's invoice returns no rows and no names", async () => {
    const { getCustomerInvoice } = await import("@/lib/db/customer-invoices");
    const detailB = await getCustomerInvoice(service, tenantB, invoiceFull, TODAY);
    assert.equal(detailB.ok, true);
    if (detailB.ok) assert.equal(detailB.data, null, "tenant-scoped detail hides the foreign invoice");

    const { getCustomerInvoice: getA } = await import("@/lib/db/customer-invoices");
    const detailA = await getA(service, tenantA, invoiceFull, TODAY);
    assert.equal(detailA.ok, true);
    if (!detailA.ok || !detailA.data) return;
    const { listCustomerInvoiceReminders } = await import("@/lib/db/customer-invoice-reminders");
    const remindersA = await listCustomerInvoiceReminders(service, tenantA, invoiceFull);
    assert.equal(remindersA.ok, true);
    if (!remindersA.ok) return;
    const crossed = await getInvoiceOverview(service, tenantB, detailA.data, remindersA.data);
    assert.equal(crossed.ok, true);
    if (crossed.ok) {
      assert.deepEqual(crossed.data.payments, []);
      assert.deepEqual(crossed.data.reminderSummary, { sentCount: 0, lastSentAt: null });
      assert.deepEqual(crossed.data.activity, []);
      assert.equal(JSON.stringify(crossed.data).includes("Ana Recorder"), false);
    }

    const other = await loadFor(tenantB, invoiceOther);
    assert.ok(other);
    assert.deepEqual(other.payments, []);
    assert.deepEqual(other.reminderSummary, { sentCount: 0, lastSentAt: null });
    assert.equal(JSON.stringify(other.activity).includes("Other Owner"), true);
    assert.equal(JSON.stringify(other.activity).includes("Ana Recorder"), false);
  });
}
