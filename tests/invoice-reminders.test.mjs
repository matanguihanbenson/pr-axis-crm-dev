import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));

/**
 * Late invoice reminders. A sent invoice past its due day with money owed is
 * overdue and can be reminded once per day. The database unique row is the
 * claim, so a second press or a second automatic run sends nothing. Quiet
 * rules refuse draft, paid, void, not-due, no-money, paused, offboarded and
 * foreign invoices before any mail or row is made. The automatic setting is
 * off by default and the database job queues one row per invoice per stage.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.log("SKIP invoice-reminders test: Supabase environment is not set.");
} else {
  const { createQuote, markQuote } = await import("@/lib/db/quotes");
  const {
    createInvoiceFromQuote,
    getCustomerInvoice,
    listCustomerInvoices,
    recordCustomerInvoicePayment,
    setCustomerInvoiceState,
  } = await import("@/lib/db/customer-invoices");
  const {
    getCustomerInvoiceReminderMode,
    listCustomerInvoiceReminders,
    setCustomerInvoiceReminderMode,
  } = await import("@/lib/db/customer-invoice-reminders");
  const { sendInvoiceToCustomer } = await import("@/app/(client)/invoices/send");
  const {
    processQueuedInvoiceReminders,
    sendCustomerInvoiceReminder,
  } = await import("@/lib/invoice-reminder-send");
  const { INVOICE_REMINDER, INVOICE_REMINDER_MODE_OPTIONS } = await import(
    "@/lib/invoice-reminders"
  );
  const {
    invoiceOverdueDays,
    invoiceOverdueDaysFor,
    invoiceOverdueWords,
  } = await import("@/lib/invoice-words");
  const { createTestProvider } = await import("@/lib/mail/providers/test");
  const { invoicePdfFilename } = await import("@/lib/invoice-pdf");

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const MAIL_SETTINGS = [
    "mail_minute_limit",
    "mail_tenant_day_limit",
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
    mail_plan_day_crm_system: "50",
    mail_plan_day_full_automate: "500",
    mail_global_day_limit: "1000",
    mail_cost_micros: "250",
    mail_warn_percent: "80",
    mail_global_paused: "false",
  };
  const savedSettings = new Map();

  const stamp = Date.now();
  const TODAY = "2026-12-15";
  const TOMORROW = "2026-12-16";
  const NOW = new Date("2026-12-15T04:00:00Z");
  const OLD_ISSUE = "2026-11-25"; // due 2026-12-09: 6 days overdue on TODAY
  const OLD_TOTAL = 15000;
  const tenants = [];
  const users = [];
  let tenantA;
  let tenantB;
  let clientA;
  let clientB;
  let personA;
  let personAEmail;
  let personBEmail;
  let invoiceA;
  let invoiceFailure;
  let invoiceDraft;
  let invoiceFuture;
  let invoicePaid;
  let invoiceVoid;
  let invoiceNoMoney;
  let invoiceB;

  async function makeTenant(label) {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Reminders QA ${label} ${stamp}`,
        slug: `reminders-qa-${label}-${stamp}`,
        status: "active",
        plan: "crm_system",
        provider: "plivo",
        a2p_status: "not_required",
        timezone: "Asia/Manila",
        currency_code: "USD",
      })
      .select("id, business_name, currency_code")
      .single();
    assert.equal(error, null, String(error));
    tenants.push(data.id);
    return data;
  }

  async function makeUser(tenantId, label) {
    const email = `reminders-${label}-${stamp}@example.com`;
    const password = `Reminders-${stamp}`;
    const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
    assert.equal(created.error, null, String(created.error));
    users.push(created.data.user.id);
    const member = await service
      .from("tenant_members")
      .insert({ tenant_id: tenantId, user_id: created.data.user.id, role: "client_admin" });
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
    return signed;
  }

  async function makePerson(tenantId, name, phone, email) {
    const { data, error } = await service
      .from("contacts")
      .insert({
        tenant_id: tenantId,
        name,
        phone,
        email,
        source: "manual",
      })
      .select("id, email")
      .single();
    assert.equal(error, null, String(error));
    return data;
  }

  async function makeAcceptedQuote(client, tenantId, contactId, lines, title) {
    const made = await createQuote(client, tenantId, {
      title,
      contactId,
      serviceId: null,
      validUntil: "2028-01-31",
      note: null,
      lines,
    });
    assert.equal(made.ok, true, JSON.stringify(made));
    if (!made.ok) throw new Error("quote was not made");
    assert.equal(made.data.saved, true, JSON.stringify(made));
    const accepted = await markQuote(client, tenantId, made.data.id, "accepted");
    assert.equal(accepted.ok, true, JSON.stringify(accepted));
    return made.data.id;
  }

  async function makeInvoice(client, tenantId, contactId, issueDay, totalCents, title, send = true) {
    const quoteId = await makeAcceptedQuote(
      client,
      tenantId,
      contactId,
      [{ description: title, quantity: 1, unitPriceCents: totalCents }],
      title,
    );
    const made = await createInvoiceFromQuote(client, tenantId, quoteId, issueDay);
    assert.equal(made.ok, true, JSON.stringify(made));
    if (!made.ok) throw new Error("invoice was not made");
    if (send) {
      const provider = createTestProvider({ ok: true, providerMessageId: `send-${made.data.id}` });
      const sent = await sendInvoiceToCustomer(service, {
        tenant: { id: tenantId, business_name: "Reminders QA", currency_code: "USD" },
        invoiceId: made.data.id,
        from: "billing@pr-axis.test",
        now: NOW,
        provider,
      });
      assert.equal(sent.status, "sent", JSON.stringify(sent));
      assert.equal(provider.calls.length, 1);
    }
    return made.data;
  }

  async function queueDue(day) {
    const { data, error } = await service.rpc("queue_due_customer_invoice_reminders", {
      p_today: day,
    });
    assert.equal(error, null, String(error));
    return Number(data);
  }

  async function reminderRows(invoiceId) {
    const { data, error } = await service
      .from("customer_invoice_reminders")
      .select("id, stage, reminder_day, to_email, status, sent_at, message_id")
      .eq("invoice_id", invoiceId)
      .order("created_at", { ascending: true });
    assert.equal(error, null, String(error));
    return data ?? [];
  }

  beforeAll(async () => {
    tenantA = await makeTenant("a");
    tenantB = await makeTenant("b");
    clientA = await makeUser(tenantA.id, "a");
    clientB = await makeUser(tenantB.id, "b");
    personAEmail = `pay-${stamp}@example.com`;
    personBEmail = `other-pay-${stamp}@example.com`;
    const a = await makePerson(
      tenantA.id,
      "Paying Customer",
      `+1679${String(stamp).slice(-6)}`,
      personAEmail,
    );
    const b = await makePerson(
      tenantB.id,
      "Foreign Customer",
      `+1679${String(stamp).slice(-5)}3`,
      personBEmail,
    );
    personA = a.id;

    const { data: settings } = await service
      .from("system_settings")
      .select("key, value")
      .in("key", MAIL_SETTINGS);
    for (const row of settings ?? []) savedSettings.set(row.key, row.value);
    for (const [key, value] of Object.entries(mailDefaults)) {
      await service.from("system_settings").upsert({ key, value }, { onConflict: "key" });
    }

    invoiceA = await makeInvoice(clientA, tenantA.id, a.id, OLD_ISSUE, OLD_TOTAL, `Overdue work ${stamp}`);
    const paidPart = await recordCustomerInvoicePayment(clientA, tenantA.id, invoiceA.id, {
      amountCents: 5000,
      paidOn: TODAY,
      method: "bank_transfer",
    });
    assert.equal(paidPart.ok, true, JSON.stringify(paidPart));

    invoiceFailure = await makeInvoice(
      clientA,
      tenantA.id,
      a.id,
      OLD_ISSUE,
      9000,
      `Retry reminder ${stamp}`,
    );
    invoiceDraft = await makeInvoice(
      clientA,
      tenantA.id,
      a.id,
      OLD_ISSUE,
      7000,
      `Draft reminder ${stamp}`,
      false,
    );
    invoiceFuture = await makeInvoice(
      clientA,
      tenantA.id,
      a.id,
      TODAY,
      6000,
      `Future reminder ${stamp}`,
    );
    invoicePaid = await makeInvoice(
      clientA,
      tenantA.id,
      a.id,
      OLD_ISSUE,
      5000,
      `Paid reminder ${stamp}`,
    );
    const markedPaid = await setCustomerInvoiceState(clientA, tenantA.id, invoicePaid.id, "paid");
    assert.equal(markedPaid.ok, true, JSON.stringify(markedPaid));
    invoiceVoid = await makeInvoice(
      clientA,
      tenantA.id,
      a.id,
      OLD_ISSUE,
      5000,
      `Void reminder ${stamp}`,
    );
    const markedVoid = await setCustomerInvoiceState(clientA, tenantA.id, invoiceVoid.id, "void");
    assert.equal(markedVoid.ok, true, JSON.stringify(markedVoid));
    invoiceNoMoney = await makeInvoice(
      clientA,
      tenantA.id,
      a.id,
      OLD_ISSUE,
      5000,
      `No money reminder ${stamp}`,
    );
    const fullPay = await service.from("customer_invoice_payments").insert({
      tenant_id: tenantA.id,
      invoice_id: invoiceNoMoney.id,
      amount_cents: 5000,
      paid_on: TODAY,
      method: "cash",
    });
    assert.equal(fullPay.error, null, String(fullPay.error));

    invoiceB = await makeInvoice(
      clientB,
      tenantB.id,
      b.id,
      OLD_ISSUE,
      8000,
      `Auto reminder ${stamp}`,
    );
  });

  afterAll(async () => {
    if (clientA) await clientA.auth.signOut();
    if (clientB) await clientB.auth.signOut();
    for (const id of users) await service.auth.admin.deleteUser(id);
    for (const id of tenants) await service.from("tenants").delete().eq("id", id);
    for (const [key, value] of savedSettings) {
      if (value === null) await service.from("system_settings").delete().eq("key", key);
      else await service.from("system_settings").upsert({ key, value }, { onConflict: "key" });
    }
  });

  test("overdue copy names the days, uses owed money and never marks a draft or closed invoice", async () => {
    assert.equal(invoiceOverdueDays(TODAY, "2026-12-09"), 6);
    assert.equal(invoiceOverdueWords(6), "Overdue by 6 days");
    assert.equal(invoiceOverdueWords(1), "Overdue by 1 day");
    assert.equal(invoiceOverdueDaysFor("sent", "2026-12-09", 100, TODAY), 6);
    assert.equal(invoiceOverdueDaysFor("sent", "2026-12-09", 0, TODAY), null);
    assert.equal(invoiceOverdueDaysFor("draft", "2026-12-09", 100, TODAY), null);
    assert.equal(invoiceOverdueDaysFor("paid", "2026-12-09", 100, TODAY), null);
    assert.equal(invoiceOverdueDaysFor("void", "2026-12-09", 100, TODAY), null);
    assert.equal(invoiceOverdueDaysFor("sent", TODAY, 100, TODAY), null);

    const detail = await getCustomerInvoice(clientA, tenantA.id, invoiceA.id, TODAY);
    assert.equal(detail.ok, true, JSON.stringify(detail));
    if (!detail.ok || !detail.data) return;
    assert.equal(detail.data.pastDue, true);
    assert.equal(detail.data.overdueDays, 6);
    assert.equal(detail.data.owedCents, 10000, "what is still owed stays after a part payment");

    const list = await listCustomerInvoices(clientA, tenantA.id, TODAY, { state: "sent" });
    assert.equal(list.ok, true, JSON.stringify(list));
    if (!list.ok) return;
    const row = list.data.rows.find((item) => item.id === invoiceA.id);
    assert.equal(row?.overdueDays, 6);
    assert.equal(row?.pastDue, true);

    const draft = await getCustomerInvoice(clientA, tenantA.id, invoiceDraft.id, TODAY);
    assert.equal(draft.ok && draft.data?.overdueDays, null);
    const paid = await getCustomerInvoice(clientA, tenantA.id, invoicePaid.id, TODAY);
    assert.equal(paid.ok && paid.data?.overdueDays, null);
    const noMoney = await getCustomerInvoice(clientA, tenantA.id, invoiceNoMoney.id, TODAY);
    assert.equal(noMoney.ok && noMoney.data?.overdueDays, null);

    const listPage = readFileSync("app/(client)/invoices/page.tsx", "utf8");
    const detailPage = readFileSync("app/(client)/invoices/[id]/page.tsx", "utf8");
    assert.match(listPage, /invoiceOverdueWords\(invoice\.overdueDays\)/);
    assert.match(detailPage, /invoiceOverdueWords\(data\.overdueDays\)/);
    assert.match(listPage, /InvoiceReminderSetting/);
    assert.match(detailPage, /InvoiceReminders/);
  });

  test("one press sends the reminder mail with the same link and log, and a second press same day sends nothing", async () => {
    const { data: invoiceRow } = await service
      .from("customer_invoices")
      .select("number, token")
      .eq("id", invoiceA.id)
      .single();
    assert.ok(invoiceRow?.token, "a sent invoice has a token");

    const provider = createTestProvider({ ok: true, providerMessageId: "reminder-1" });
    const sent = await sendCustomerInvoiceReminder(service, {
      tenantId: tenantA.id,
      invoiceId: invoiceA.id,
      day: TODAY,
      from: "billing@pr-axis.test",
      now: NOW,
      provider,
    });
    assert.equal(sent.ok, true, JSON.stringify(sent));
    assert.equal(provider.calls.length, 1, "one reminder mail leaves");

    const mail = provider.calls[0];
    assert.ok(mail.from.includes(tenantA.business_name), "the business name is the sender");
    assert.equal(mail.envelope.to[0], personAEmail);
    assert.ok(mail.subjectText.includes(invoiceRow.number), "the subject names the invoice");
    assert.match(mail.subjectText, /reminder/i);
    assert.ok(mail.text.includes(invoiceRow.number), "the mail names the invoice");
    assert.ok(mail.text.includes("$100.00"), "the mail names what is still owed");
    assert.ok(mail.text.includes("Dec 9, 2026"), "the mail names the due day");
    assert.ok(mail.text.includes(`/i/${invoiceRow.token}`), "the mail uses the same invoice link");
    assert.ok(mail.text.includes(invoiceRow.token));
    assert.equal(mail.attachments.length, 1, "the reminder reuses the invoice PDF attachment");
    const pdf = mail.attachments[0];
    assert.equal(pdf.filename, invoicePdfFilename(invoiceRow.number, "Paying Customer"));
    assert.equal(pdf.contentType, "application/pdf");
    assert.equal(Buffer.from(pdf.content).subarray(0, 5).toString("latin1"), "%PDF-");

    const logged = await listCustomerInvoiceReminders(service, tenantA.id, invoiceA.id);
    assert.equal(logged.ok, true, JSON.stringify(logged));
    if (!logged.ok) return;
    const todayLog = logged.data.find((row) => row.reminderDay === TODAY);
    assert.ok(todayLog, "the reminder log shows the sent line");
    assert.equal(todayLog.toEmail, personAEmail);
    assert.equal(new Date(todayLog.sentAt).toISOString(), NOW.toISOString());
    assert.equal(todayLog.stage, "manual");

    const outbox = await service
      .from("mail_outbox")
      .select("reason, message_key, state")
      .eq("message_key", `invoice-reminder:${invoiceA.id}:manual:${TODAY}`)
      .maybeSingle();
    assert.equal(outbox.error, null, String(outbox.error));
    assert.equal(outbox.data?.reason, "invoice_reminder");
    assert.equal(outbox.data?.state, "sent");

    const rowsAfterFirst = await reminderRows(invoiceA.id);
    assert.equal(rowsAfterFirst.length, 1);
    assert.equal(rowsAfterFirst[0].status, "sent");

    const secondProvider = createTestProvider({ ok: true, providerMessageId: "reminder-2" });
    const second = await sendCustomerInvoiceReminder(service, {
      tenantId: tenantA.id,
      invoiceId: invoiceA.id,
      day: TODAY,
      from: "billing@pr-axis.test",
      now: new Date(NOW.getTime() + 60_000),
      provider: secondProvider,
    });
    assert.equal(second.ok, false, "the second press same day is refused");
    assert.equal(second.error, INVOICE_REMINDER.alreadyToday);
    assert.equal(secondProvider.calls.length, 0, "no second mail leaves");
    assert.equal((await reminderRows(invoiceA.id)).length, 1, "no second row is made");

    const nextProvider = createTestProvider({ ok: true, providerMessageId: "reminder-3" });
    const nextDay = await sendCustomerInvoiceReminder(service, {
      tenantId: tenantA.id,
      invoiceId: invoiceA.id,
      day: TOMORROW,
      from: "billing@pr-axis.test",
      now: new Date(NOW.getTime() + 86_400_000),
      provider: nextProvider,
    });
    assert.equal(nextDay.ok, true, JSON.stringify(nextDay));
    assert.equal(nextProvider.calls.length, 1, "the next day allows one new reminder");
    const afterNext = await listCustomerInvoiceReminders(service, tenantA.id, invoiceA.id);
    assert.equal(afterNext.ok && afterNext.data.length, 2, "two log lines for two days");
  });

  test("a failed reminder removes its claim so the same day can try again", async () => {
    const bad = createTestProvider({ ok: false, reason: "rejected", status: 422 });
    const failed = await sendCustomerInvoiceReminder(service, {
      tenantId: tenantA.id,
      invoiceId: invoiceFailure.id,
      day: TODAY,
      from: "billing@pr-axis.test",
      now: NOW,
      provider: bad,
    });
    assert.equal(failed.ok, false);
    assert.equal(bad.calls.length, 1);
    assert.equal((await reminderRows(invoiceFailure.id)).length, 0, "the failed claim is gone");
    const failedOutbox = await service
      .from("mail_outbox")
      .select("state, reason, error")
      .eq("message_key", `invoice-reminder:${invoiceFailure.id}:manual:${TODAY}`)
      .maybeSingle();
    assert.equal(failedOutbox.data?.state, "failed", "the failed outbox row is kept");

    const good = createTestProvider({ ok: true, providerMessageId: "retry-reminder" });
    const retry = await sendCustomerInvoiceReminder(service, {
      tenantId: tenantA.id,
      invoiceId: invoiceFailure.id,
      day: TODAY,
      from: "billing@pr-axis.test",
      now: new Date(NOW.getTime() + 60_000),
      provider: good,
    });
    assert.equal(retry.ok, true, JSON.stringify(retry));
    assert.equal(good.calls.length, 1);
    const rows = await reminderRows(invoiceFailure.id);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].status, "sent");
    assert.ok(rows[0].message_id, "the sent row points at the message");
  });

  test("quiet rules refuse draft, paid, void, not due, no money, paused, offboarded and foreign invoices", async () => {
    const cases = [
      { invoiceId: invoiceDraft.id, error: INVOICE_REMINDER.draft, label: "draft" },
      { invoiceId: invoicePaid.id, error: INVOICE_REMINDER.paid, label: "paid" },
      { invoiceId: invoiceVoid.id, error: INVOICE_REMINDER.void, label: "void" },
      { invoiceId: invoiceFuture.id, error: INVOICE_REMINDER.notOverdue, label: "not due" },
      { invoiceId: invoiceNoMoney.id, error: INVOICE_REMINDER.noMoney, label: "no money owed" },
    ];
    for (const item of cases) {
      const provider = createTestProvider({ ok: true, providerMessageId: `never-${item.label}` });
      const result = await sendCustomerInvoiceReminder(service, {
        tenantId: tenantA.id,
        invoiceId: item.invoiceId,
        day: TODAY,
        from: "billing@pr-axis.test",
        now: NOW,
        provider,
      });
      assert.equal(result.ok, false, `${item.label} is refused`);
      assert.equal(result.error, item.error, `${item.label} has a plain sentence`);
      assert.equal(provider.calls.length, 0, `${item.label} sends no mail`);
      assert.equal((await reminderRows(item.invoiceId)).length, 0, `${item.label} writes no row`);
    }

    const pausedProvider = createTestProvider({ ok: true, providerMessageId: "never-paused" });
    const pausedTenant = await service.from("tenants").update({ status: "paused" }).eq("id", tenantA.id);
    assert.equal(pausedTenant.error, null, String(pausedTenant.error));
    const paused = await sendCustomerInvoiceReminder(service, {
      tenantId: tenantA.id,
      invoiceId: invoiceFailure.id,
      day: TOMORROW,
      from: "billing@pr-axis.test",
      now: NOW,
      provider: pausedProvider,
    });
    assert.equal(paused.ok, false);
    assert.equal(paused.error, INVOICE_REMINDER.paused);
    assert.equal(pausedProvider.calls.length, 0);

    const offboardedProvider = createTestProvider({ ok: true, providerMessageId: "never-off" });
    await service.from("tenants").update({ status: "offboarded" }).eq("id", tenantA.id);
    const offboarded = await sendCustomerInvoiceReminder(service, {
      tenantId: tenantA.id,
      invoiceId: invoiceFailure.id,
      day: TOMORROW,
      from: "billing@pr-axis.test",
      now: NOW,
      provider: offboardedProvider,
    });
    assert.equal(offboarded.ok, false);
    assert.equal(offboarded.error, INVOICE_REMINDER.offboarded);
    assert.equal(offboardedProvider.calls.length, 0);
    await service.from("tenants").update({ status: "active" }).eq("id", tenantA.id);

    const before = await reminderRows(invoiceA.id);
    const foreignProvider = createTestProvider({ ok: true, providerMessageId: "never-foreign" });
    const foreign = await sendCustomerInvoiceReminder(service, {
      tenantId: tenantB.id,
      invoiceId: invoiceA.id,
      day: TODAY,
      from: "billing@pr-axis.test",
      now: NOW,
      provider: foreignProvider,
    });
    assert.equal(foreign.ok, false);
    assert.equal(foreign.error, INVOICE_REMINDER.notFound);
    assert.equal(foreignProvider.calls.length, 0, "another business's invoice sends nothing");
    assert.equal((await reminderRows(invoiceA.id)).length, before.length, "nothing is written");
  });

  test("automatic reminders are off by default, set by the owner, queue once and process once", async () => {
    assert.deepEqual(
      INVOICE_REMINDER_MODE_OPTIONS.map((item) => item.value),
      ["off", "remind", "auto_3_days"],
    );
    const modeA = await getCustomerInvoiceReminderMode(service, tenantA.id);
    const modeB = await getCustomerInvoiceReminderMode(service, tenantB.id);
    assert.equal(modeA.ok && modeA.data, "off");
    assert.equal(modeB.ok && modeB.data, "off");

    assert.equal(await queueDue(TODAY), 0, "off by default queues nothing");

    const setRemind = await setCustomerInvoiceReminderMode(clientA, tenantA.id, "remind");
    assert.equal(setRemind.ok, true, JSON.stringify(setRemind));
    const remindMode = await getCustomerInvoiceReminderMode(service, tenantA.id);
    assert.equal(remindMode.ok && remindMode.data, "remind");
    assert.equal(await queueDue(TODAY), 0, "remind mode queues no automatic mail");

    const foreignSetting = await setCustomerInvoiceReminderMode(clientB, tenantA.id, "auto_3_days");
    assert.equal(foreignSetting.ok, false, "another business cannot change the setting");

    const setOff = await setCustomerInvoiceReminderMode(clientA, tenantA.id, "off");
    assert.equal(setOff.ok, true, JSON.stringify(setOff));
    const offAgain = await getCustomerInvoiceReminderMode(service, tenantA.id);
    assert.equal(offAgain.ok && offAgain.data, "off");

    const setAuto = await setCustomerInvoiceReminderMode(clientB, tenantB.id, "auto_3_days");
    assert.equal(setAuto.ok, true, JSON.stringify(setAuto));
    const autoMode = await getCustomerInvoiceReminderMode(service, tenantB.id);
    assert.equal(autoMode.ok && autoMode.data, "auto_3_days");

    assert.equal(await queueDue(TODAY), 1, "the database job queues one due auto reminder");
    const queuedRows = await reminderRows(invoiceB.id);
    assert.equal(queuedRows.length, 1);
    assert.equal(queuedRows[0].stage, "auto_3_days");
    assert.equal(queuedRows[0].status, "queued");
    assert.equal(queuedRows[0].reminder_day, TODAY);

    assert.equal(await queueDue(TODAY), 0, "a second queue run adds no row");
    assert.equal((await reminderRows(invoiceB.id)).length, 1, "one unique row per stage");

    const jobs = await service.rpc("queue_due_customer_invoice_reminders", { p_today: TODAY });
    assert.equal(jobs.error, null, String(jobs.error));

    const provider = createTestProvider({ ok: true, providerMessageId: "auto-reminder-1" });
    const firstRun = await processQueuedInvoiceReminders(service, {
      from: "billing@pr-axis.test",
      now: NOW,
      provider,
    });
    assert.equal(firstRun.ok, true, JSON.stringify(firstRun));
    if (!firstRun.ok) return;
    assert.equal(firstRun.sent, 1, "one queued reminder is sent");
    assert.equal(firstRun.skipped, 0);
    assert.equal(firstRun.failed, 0);
    assert.equal(provider.calls.length, 1, "one automatic mail leaves");
    const mail = provider.calls[0];
    assert.ok(mail.text.includes(invoiceB.number));
    assert.ok(mail.text.includes("$80.00"));
    assert.ok(mail.text.includes("Dec 9, 2026"));
    assert.ok(mail.text.includes("/i/"));

    const sentRows = await reminderRows(invoiceB.id);
    assert.equal(sentRows.length, 1);
    assert.equal(sentRows[0].status, "sent");
    assert.equal(new Date(sentRows[0].sent_at).toISOString(), NOW.toISOString());
    assert.ok(sentRows[0].message_id);

    const secondProvider = createTestProvider({ ok: true, providerMessageId: "auto-reminder-2" });
    const secondRun = await processQueuedInvoiceReminders(service, {
      from: "billing@pr-axis.test",
      now: new Date(NOW.getTime() + 60_000),
      provider: secondProvider,
    });
    assert.equal(secondRun.ok, true, JSON.stringify(secondRun));
    if (!secondRun.ok) return;
    assert.equal(secondRun.sent, 0, "a second processing run sends nothing");
    assert.equal(secondRun.skipped, 0);
    assert.equal(secondRun.failed, 0);
    assert.equal(secondProvider.calls.length, 0, "no second automatic mail leaves");
    const afterSecond = await reminderRows(invoiceB.id);
    assert.equal(afterSecond.length, 1);
    assert.equal(afterSecond[0].status, "sent");
    assert.equal(afterSecond[0].sent_at, sentRows[0].sent_at, "the second run changes nothing");
    assert.equal(await queueDue(TODAY), 0, "the stage row stays unique");

    const sameDayManual = await sendCustomerInvoiceReminder(service, {
      tenantId: tenantB.id,
      invoiceId: invoiceB.id,
      day: TODAY,
      from: "billing@pr-axis.test",
      now: NOW,
      provider: createTestProvider({ ok: true, providerMessageId: "manual-same-day" }),
    });
    assert.equal(sameDayManual.ok, false, "a manual reminder cannot repeat the same day as an auto one");
    assert.equal(sameDayManual.error, INVOICE_REMINDER.alreadyToday);

    const source = readFileSync("supabase/migrations/20261215016000_customer_invoice_reminders.sql", "utf8");
    assert.match(source, /queue-customer-invoice-reminders/);
    assert.match(source, /customer_invoice_reminders_auto_stage_uidx/);
    assert.match(source, /customer_invoice_reminders_invoice_day_uidx/);
  });
}
