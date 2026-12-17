import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();
const hasDatabase = Boolean(url && anonKey && serviceKey && databaseUrl);

mock.module("server-only", () => ({}));

const {
  adminReportRange,
  churnMonthLine,
  computeChurnMonths,
  currencyCodes,
  formatCents,
  formatChurnRate,
  parseAdminReportRange,
  recurringRevenue,
  sixMonthChurn,
} = await import("@/lib/reports/admin-reports");
const { readPaymentFeeRates, summarizePaymentFees, paymentFeeCents } = await import(
  "@/lib/payments/fees"
);

const NOW = new Date("2026-12-15T03:00:00.000Z");
const PACKAGE_PRICES = {
  starter: { priceCents: 0, pricePhpCentavos: 0 },
  crm_system: { priceCents: 1900, pricePhpCentavos: 109900 },
  full_automate: { priceCents: 4900, pricePhpCentavos: 279900 },
};

test("the date ranges use Manila month boundaries and six month buckets", () => {
  const thisMonth = adminReportRange("this_month", NOW);
  assert.equal(thisMonth.selectedLabel, "December 2026");
  assert.equal(thisMonth.previousLabel, "November 2026");
  assert.equal(thisMonth.startIso, "2026-11-30T16:00:00.000Z");
  assert.equal(thisMonth.endIso, "2026-12-31T16:00:00.000Z");
  assert.equal(thisMonth.previousStartIso, "2026-10-31T16:00:00.000Z");
  assert.deepEqual(
    thisMonth.months.map((month) => month.key),
    ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"],
  );

  const lastMonth = adminReportRange("last_month", NOW);
  assert.equal(lastMonth.selectedLabel, "November 2026");
  assert.equal(lastMonth.previousLabel, "October 2026");
  assert.equal(lastMonth.startIso, "2026-10-31T16:00:00.000Z");
  assert.equal(lastMonth.endIso, "2026-11-30T16:00:00.000Z");

  const sixMonths = adminReportRange("last_6_months", NOW);
  assert.equal(sixMonths.selectedLabel, "July 2026 to December 2026");
  assert.equal(sixMonths.previousLabel, "January 2026 to June 2026");
  assert.equal(sixMonths.startIso, "2026-06-30T16:00:00.000Z");
  assert.equal(sixMonths.endIso, "2026-12-31T16:00:00.000Z");
  assert.equal(sixMonths.months.length, 6);
});

test("an unknown range falls back to this month", () => {
  assert.equal(parseAdminReportRange(undefined), "this_month");
  assert.equal(parseAdminReportRange("bad"), "this_month");
  assert.equal(parseAdminReportRange("last_6_months"), "last_6_months");
});

test("the currency split keeps peso and dollar rows and money formats by currency", () => {
  assert.deepEqual(currencyCodes({}, {}), ["PHP", "USD"]);
  assert.deepEqual(currencyCodes({ EUR: 500 }, { USD: 100 }), ["PHP", "USD", "EUR"]);
  assert.match(formatCents(109900, "PHP"), /1,099/);
  assert.match(formatCents(1900, "USD"), /19/);
  assert.equal(formatCents(null, "PHP"), "Not tracked yet");
});

test("recurring revenue uses the saved plan prices and misses a missing price honestly", () => {
  const result = recurringRevenue({ starter: 1, crm_system: 2, full_automate: 1 }, PACKAGE_PRICES);
  assert.equal(result.paidAccounts, 3);
  assert.equal(result.totalCents, 2 * 1900 + 4900);
  assert.equal(result.totalPhpCentavos, 2 * 109900 + 279900);
  assert.equal(result.rows.find((row) => row.plan === "starter")?.mrrCents, 0);

  const missing = recurringRevenue(
    { starter: 0, crm_system: 1, full_automate: 0 },
    { ...PACKAGE_PRICES, crm_system: { priceCents: null, pricePhpCentavos: 109900 } },
  );
  assert.equal(missing.totalCents, null);
  assert.equal(missing.rows.find((row) => row.plan === "crm_system")?.mrrCents, null);
});

test("churn uses the saved start-of-month base and says plainly when it is missing", () => {
  const range = adminReportRange("this_month", NOW);
  const months = range.months.map((month) => ({
    key: month.key,
    paid: {},
    churnLost: month.key === "2026-11" ? 2 : 0,
    churnBase: month.key === "2026-11" ? 40 : month.key === "2026-12" ? null : 50,
  }));
  const churn = computeChurnMonths(range, months, NOW);
  const november = churn.find((month) => month.key === "2026-11");
  const december = churn.find((month) => month.key === "2026-12");
  assert.equal(november?.ratePercent, 5);
  assert.match(churnMonthLine(november), /5% \(2 of 40 paying accounts at the start of the month\)/);
  assert.equal(december?.ratePercent, null);
  assert.equal(december?.reason, "no_base");
  assert.match(churnMonthLine(december), /No paying-account base was saved/);

  const zeroBase = computeChurnMonths(
    adminReportRange("last_month", NOW),
    [
      {
        key: "2026-11",
        paid: {},
        churnLost: 1,
        churnBase: 0,
      },
    ],
    NOW,
  ).at(-1);
  assert.equal(zeroBase?.ratePercent, null);
  assert.equal(zeroBase?.reason, "no_base_accounts");

  const future = computeChurnMonths(range, months, new Date("2026-01-15T00:00:00.000Z"));
  assert.equal(future.at(-1)?.reason, "not_started");
  assert.match(churnMonthLine(future.at(-1)), /has not started yet/);

  const partial = sixMonthChurn(churn);
  assert.equal(partial.ratePercent, null);
  assert.equal(partial.missingBase, true);

  const complete = sixMonthChurn(churn.map((month) => ({ ...month, reason: month.reason === "no_base" ? null : month.reason, baseAccounts: month.baseAccounts ?? 50, ratePercent: month.reason === "no_base" ? 0 : month.ratePercent })));
  assert.equal(complete.ratePercent, 0.7);
  assert.equal(formatChurnRate(2), "2%");
  assert.equal(formatChurnRate(2.5), "2.5%");
});

if (!hasDatabase) {
  test("admin report RPC refuses clients and returns totals to an admin", () => {
    console.log("SKIP admin report RPC test: Supabase environment is not set.");
  });
} else {
  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const db = connectDatabase(databaseUrl);
  const stamp = Date.now();
  const tenants = [];
  const users = [];
  const orderIds = [];
  const churnHistoryIds = [];
  const churnBaseKeys = [];
  let adminUser;
  let clientAdmin;
  let clientUser;
  let ownerTenant;
  let adminClient;
  let clientAdminClient;
  let clientUserClient;
  let baseline;

  const ARGS = {
    p_period_start: "2031-03-01T00:00:00.000Z",
    p_period_end: "2031-04-01T00:00:00.000Z",
    p_previous_start: "2031-02-01T00:00:00.000Z",
    p_previous_end: "2031-03-01T00:00:00.000Z",
    p_month_keys: ["2030-10", "2030-11", "2030-12", "2031-01", "2031-02", "2031-03"],
    p_month_starts: [
      "2030-10-01T00:00:00.000Z",
      "2030-11-01T00:00:00.000Z",
      "2030-12-01T00:00:00.000Z",
      "2031-01-01T00:00:00.000Z",
      "2031-02-01T00:00:00.000Z",
      "2031-03-01T00:00:00.000Z",
    ],
    p_month_ends: [
      "2030-11-01T00:00:00.000Z",
      "2030-12-01T00:00:00.000Z",
      "2031-01-01T00:00:00.000Z",
      "2031-02-01T00:00:00.000Z",
      "2031-03-01T00:00:00.000Z",
      "2031-04-01T00:00:00.000Z",
    ],
  };

  function amount(value) {
    const number = Number(value ?? 0);
    return Number.isFinite(number) ? number : 0;
  }

  async function makeTenant(label, plan, status, deletedAt = null) {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Admin reports QA ${label} ${stamp}`,
        slug: `admin-reports-${label}-${stamp}`,
        status,
        plan,
        provider: "plivo",
        a2p_status: "not_required",
        currency_code: "PHP",
        timezone: "Asia/Manila",
        deleted_at: deletedAt,
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    tenants.push(data.id);
    return data.id;
  }

  async function makeUser(label, role, tenantId = null) {
    const email = `admin-reports-${label}-${stamp}@example.com`;
    const password = `Reports-${stamp}`;
    const created = await service.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    assert.equal(created.error, null, String(created.error));
    users.push(created.data.user.id);
    if (tenantId) {
      const member = await service.from("tenant_members").insert({
        tenant_id: tenantId,
        user_id: created.data.user.id,
        role: role === "client_admin" ? "client_admin" : "client_user",
      });
      assert.equal(member.error, null, String(member.error));
    }
    const updated = await service
      .from("profiles")
      .update({ role, tenant_id: tenantId, active_tenant_id: tenantId })
      .eq("id", created.data.user.id);
    assert.equal(updated.error, null, String(updated.error));
    const client = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const signedIn = await client.auth.signInWithPassword({ email, password });
    assert.equal(signedIn.error, null, String(signedIn.error));
    return { id: created.data.user.id, client };
  }

  async function addOrder(values) {
    const { data, error } = await service
      .from("payment_orders")
      .insert({ provider: "paymongo", ...values })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    orderIds.push(data.id);
    return data.id;
  }

  beforeAll(async () => {
    await db.unsafe(readFileSync("supabase/migrations/20261215020000_admin_reports.sql", "utf8"));
    await db.unsafe(readFileSync("supabase/migrations/20261218020000_fee_rates_churn_base.sql", "utf8"));
    await db.unsafe("notify pgrst, 'reload schema'");

    adminUser = await makeUser("admin", "praxis_admin");
    adminClient = adminUser.client;
    const before = await adminClient.rpc("admin_report_totals", ARGS);
    assert.equal(before.error, null, String(before.error));
    baseline = before.data;

    ownerTenant = await makeTenant("owner", "crm_system", "active");
    await makeTenant("agency", "full_automate", "active");
    await makeTenant("starter", "starter", "active");
    await makeTenant("paused", "full_automate", "paused");
    await makeTenant("deleted", "crm_system", "offboarded", new Date().toISOString());

    clientAdmin = await makeUser("client-admin", "client_admin", ownerTenant);
    clientUser = await makeUser("client-user", "client_user", ownerTenant);
    clientAdminClient = clientAdmin.client;
    clientUserClient = clientUser.client;
  });

  afterAll(async () => {
    if (orderIds.length > 0) {
      await service.from("payment_orders").delete().in("id", orderIds);
    }
    if (churnHistoryIds.length > 0) {
      await service.from("subscription_history").delete().in("id", churnHistoryIds);
    }
    if (churnBaseKeys.length > 0) {
      await service.from("report_churn_bases").delete().in("month_key", churnBaseKeys);
    }
    if (users.length > 0) {
      await service.from("business_slots").delete().in("user_id", users);
    }
    if (tenants.length > 0) {
      await service.from("tenants").delete().in("id", tenants);
    }
    for (const userId of users) {
      await service.auth.admin.deleteUser(userId);
    }
    await db.close();
  });

  test("clients and non-admin members cannot call the reporting data function", async () => {
    const adminDenied = await clientAdminClient.rpc("admin_report_totals", ARGS);
    assert.ok(adminDenied.error, "a client admin is refused");
    assert.match(String(adminDenied.error.message), /CRM_UNAUTHORIZED/);
    assert.equal(adminDenied.data, null);

    const memberDenied = await clientUserClient.rpc("admin_report_totals", ARGS);
    assert.ok(memberDenied.error, "a client user is refused");
    assert.match(String(memberDenied.error.message), /CRM_UNAUTHORIZED/);
    assert.equal(memberDenied.data, null);
  });

  test("an admin sees exact plan counts, money split, upgrades, failed orders and slots", async () => {
    const ownerUserId = clientAdmin.id;
    await addOrder({
      tenant_id: ownerTenant,
      user_id: ownerUserId,
      kind: "plan_upgrade",
      plan: "full_automate",
      amount_cents: 279900,
      currency: "PHP",
      status: "paid",
      paid_at: "2031-03-05T10:00:00.000Z",
    });
    await addOrder({
      tenant_id: ownerTenant,
      user_id: ownerUserId,
      kind: "slot",
      plan: null,
      amount_cents: 145000,
      currency: "PHP",
      status: "paid",
      paid_at: "2031-03-06T10:00:00.000Z",
    });
    await addOrder({
      tenant_id: ownerTenant,
      user_id: ownerUserId,
      kind: "slot",
      plan: null,
      amount_cents: 2500,
      currency: "USD",
      status: "paid",
      paid_at: "2031-03-07T10:00:00.000Z",
    });
    await addOrder({
      tenant_id: ownerTenant,
      user_id: ownerUserId,
      kind: "plan_upgrade",
      plan: "full_automate",
      amount_cents: 109900,
      currency: "PHP",
      status: "paid",
      paid_at: "2031-02-10T10:00:00.000Z",
    });
    await addOrder({
      tenant_id: ownerTenant,
      user_id: ownerUserId,
      kind: "plan_upgrade",
      plan: "full_automate",
      amount_cents: 109900,
      currency: "PHP",
      status: "failed",
      failed_at: "2031-03-08T10:00:00.000Z",
    });
    await addOrder({
      tenant_id: ownerTenant,
      user_id: ownerUserId,
      kind: "plan_upgrade",
      plan: "full_automate",
      amount_cents: 1900,
      currency: "USD",
      status: "failed",
      failed_at: "2031-03-09T10:00:00.000Z",
    });

    const opened = await service.from("business_slots").insert({
      user_id: ownerUserId,
      request_key: randomUUID(),
      price_cents: 145000,
      monthly_cents: 85000,
      opened_at: "2031-03-06T10:00:00.000Z",
      closed_at: null,
    });
    assert.equal(opened.error, null, String(opened.error));
    const closed = await service.from("business_slots").insert({
      user_id: ownerUserId,
      request_key: randomUUID(),
      price_cents: 145000,
      monthly_cents: 85000,
      opened_at: "2031-03-06T10:00:00.000Z",
      closed_at: "2031-03-07T10:00:00.000Z",
    });
    assert.equal(closed.error, null, String(closed.error));

    const after = await adminClient.rpc("admin_report_totals", ARGS);
    assert.equal(after.error, null, String(after.error));
    const current = after.data;

    assert.equal(amount(current.plans.starter) - amount(baseline.plans.starter), 1);
    assert.equal(amount(current.plans.crm_system) - amount(baseline.plans.crm_system), 1);
    assert.equal(amount(current.plans.full_automate) - amount(baseline.plans.full_automate), 1);
    assert.equal(amount(current.active_slots) - amount(baseline.active_slots), 1);

    assert.equal(
      amount(current.period.paid.PHP) - amount(baseline.period.paid.PHP),
      279900 + 145000,
    );
    assert.equal(
      amount(current.period.paid.USD) - amount(baseline.period.paid.USD),
      2500,
    );
    assert.equal(
      amount(current.period.slots_paid.PHP) - amount(baseline.period.slots_paid.PHP),
      145000,
    );
    assert.equal(
      amount(current.period.slots_paid.USD) - amount(baseline.period.slots_paid.USD),
      2500,
    );
    assert.equal(amount(current.period.slots_bought) - amount(baseline.period.slots_bought), 2);
    assert.equal(amount(current.period.failed_count) - amount(baseline.period.failed_count), 2);
    assert.equal(
      amount(current.period.failed.PHP) - amount(baseline.period.failed.PHP),
      109900,
    );
    assert.equal(amount(current.period.failed.USD) - amount(baseline.period.failed.USD), 1900);

    const upgrades = current.period.upgrades.filter(
      (upgrade) => upgrade.paid_at === "2031-03-05T10:00:00+00:00" && upgrade.plan === "full_automate",
    );
    assert.equal(upgrades.length, 1);
    assert.equal(amount(current.previous.paid.PHP) - amount(baseline.previous.paid.PHP), 109900);

    const march = current.months.find((month) => month.key === "2031-03");
    assert.equal(amount(march?.paid.PHP) - amount(baseline.months.find((month) => month.key === "2031-03")?.paid.PHP), 279900 + 145000);
    assert.equal(amount(march?.paid.USD) - amount(baseline.months.find((month) => month.key === "2031-03")?.paid.USD), 2500);
    const february = current.months.find((month) => month.key === "2031-02");
    assert.equal(
      amount(february?.paid.PHP) - amount(baseline.months.find((month) => month.key === "2031-02")?.paid.PHP),
      109900,
    );

    assert.ok(Array.isArray(current.period.paid_orders), "paid orders are returned for per-order fees");
    assert.ok(
      current.period.paid_orders.some(
        (order) => order.currency === "PHP" && amount(order.amount_cents) === 145000,
      ),
    );
    assert.ok(
      current.period.paid_orders.some(
        (order) => order.currency === "USD" && amount(order.amount_cents) === 2500,
      ),
    );

    const rates = await readPaymentFeeRates();
    const baselineFeeSummary = summarizePaymentFees(
      (baseline.period.paid_orders ?? []).map((order) => ({
        currency: order.currency,
        amountCents: amount(order.amount_cents),
      })),
      rates,
    );
    const feeSummary = summarizePaymentFees(
      current.period.paid_orders.map((order) => ({
        currency: order.currency,
        amountCents: amount(order.amount_cents),
      })),
      rates,
    );
    assert.equal(
      feeSummary.PHP.feeCents - (baselineFeeSummary.PHP?.feeCents ?? 0),
      paymentFeeCents(279900, rates.PHP) + paymentFeeCents(145000, rates.PHP),
      "March peso fees use the peso rate per order",
    );
    assert.equal(
      feeSummary.USD.feeCents - (baselineFeeSummary.USD?.feeCents ?? 0),
      paymentFeeCents(2500, rates.USD),
      "March dollar fees use the dollar rate",
    );
  });

  test("churn data counts lost accounts against the saved start-of-month base only", async () => {
    const baseMonths = [
      { key: "2040-01", start: "2040-01-01T00:00:00.000Z", end: "2040-02-01T00:00:00.000Z" },
      { key: "2040-02", start: "2040-02-01T00:00:00.000Z", end: "2040-03-01T00:00:00.000Z" },
    ];
    churnBaseKeys.push("2040-01", "2040-07");
    await service.from("report_churn_bases").delete().in("month_key", churnBaseKeys);
    const insertedBase = await service.from("report_churn_bases").insert({
      month_key: "2040-01",
      month_start: baseMonths[0].start,
      paying_accounts: 40,
    });
    assert.equal(insertedBase.error, null, String(insertedBase.error));

    const lostRows = await service.from("subscription_history").insert([
      {
        tenant_id: ownerTenant,
        kind: "cancellation",
        plan: "crm_system",
        occurred_at: "2040-01-10T10:00:00.000Z",
        provider: "polar",
        event_key: `admin-reports-churn-${stamp}-1`,
      },
      {
        tenant_id: ownerTenant,
        kind: "revocation",
        plan: "crm_system",
        occurred_at: "2040-01-11T10:00:00.000Z",
        provider: "polar",
        event_key: `admin-reports-churn-${stamp}-2`,
      },
    ]).select("id");
    assert.equal(lostRows.error, null, String(lostRows.error));
    churnHistoryIds.push(...(lostRows.data ?? []).map((row) => row.id));

    const rpc = await adminClient.rpc("admin_report_totals", {
      p_period_start: baseMonths[0].start,
      p_period_end: baseMonths[1].end,
      p_previous_start: "2039-11-01T00:00:00.000Z",
      p_previous_end: "2040-01-01T00:00:00.000Z",
      p_month_keys: baseMonths.map((month) => month.key),
      p_month_starts: baseMonths.map((month) => month.start),
      p_month_ends: baseMonths.map((month) => month.end),
    });
    assert.equal(rpc.error, null, String(rpc.error));
    const january = rpc.data.months.find((month) => month.key === "2040-01");
    const february = rpc.data.months.find((month) => month.key === "2040-02");
    assert.equal(amount(january.churn_base), 40);
    assert.equal(amount(january.churn_lost), 1, "one account lost even with two events for the same account");
    assert.equal(february.churn_base, null, "a month with no base row returns no base");
    assert.equal(amount(february.churn_lost), 0);

    const captured = await service.rpc("capture_report_churn_base", {
      p_month_start: "2040-06-30T16:00:00.000Z",
    });
    assert.equal(captured.error, null, String(captured.error));
    assert.equal(captured.data.month_key, "2040-07");
    assert.equal(captured.data.inserted, true);
    assert.ok(captured.data.paying_accounts >= 1);
    const again = await service.rpc("capture_report_churn_base", {
      p_month_start: "2040-06-30T16:00:00.000Z",
    });
    assert.equal(again.data.inserted, false);
    const denied = await clientAdminClient.rpc("capture_report_churn_base", {
      p_month_start: "2040-06-30T16:00:00.000Z",
    });
    assert.ok(denied.error, "a client cannot capture a churn base");
  });
}
