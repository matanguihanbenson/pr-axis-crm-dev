/**
 * Dev seed for the money screens walk. It adds one client, two sent invoices
 * with past due days, one paid payment, one refunded payment, two expenses in
 * different categories and two bills with no paid day to one dev tenant, then
 * prints what it made and what the Payments readers count.
 *
 * Dev only: it refuses when DATABASE_URL is missing or points at the production
 * database. It is repeatable: every row has a fixed id, and each run deletes
 * the rows the previous run made before it writes them again.
 *
 * Run: node scripts/seed-money-dev.mjs [--tenant <slug>]
 * The default tenant is quote-reason-20261225q.
 */
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const env = Object.fromEntries(
  readFileSync(".env.local", "utf8")
    .split(/\r?\n/)
    .filter((line) => line.includes("=") && !line.trim().startsWith("#"))
    .map((line) => {
      const at = line.indexOf("=");
      return [line.slice(0, at).trim(), line.slice(at + 1).trim().replace(/^"|"$/g, "")];
    }),
);

const url = env.NEXT_PUBLIC_SUPABASE_URL;
const key = env.SUPABASE_SERVICE_ROLE_KEY;
const devDatabase = env.DATABASE_URL;
const productionDatabase = env.PRODUCTION_DATABASE_URL;
if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");
if (!devDatabase) throw new Error("DATABASE_URL is required, so the seed can tell dev from production");
if (productionDatabase && devDatabase === productionDatabase) {
  throw new Error("DATABASE_URL points at the production database; the seed refuses to run");
}

const slugAt = process.argv.indexOf("--tenant");
const tenantSlug = slugAt > -1 ? process.argv[slugAt + 1] : "quote-reason-20261225q";
if (!tenantSlug) throw new Error("--tenant needs a business slug");

const db = createClient(url, key, { auth: { persistSession: false } });

const IDS = {
  contact: "5eed1000-0000-4000-8000-000000000001",
  invoiceOne: "5eed1000-0000-4000-8000-000000000002",
  invoiceTwo: "5eed1000-0000-4000-8000-000000000003",
  paymentPaid: "5eed1000-0000-4000-8000-000000000004",
  paymentRefunded: "5eed1000-0000-4000-8000-000000000005",
  expenseOne: "5eed1000-0000-4000-8000-000000000006",
  expenseTwo: "5eed1000-0000-4000-8000-000000000007",
  rentSoon: "5eed1000-0000-4000-8000-000000000008",
  rentLate: "5eed1000-0000-4000-8000-000000000009",
};

const CURRENCY = "PHP";
const NOW = new Date();
const today = NOW.toISOString().slice(0, 10);
const day = (back) => new Date(NOW.getTime() - back * 86_400_000).toISOString().slice(0, 10);
const monthStart = `${today.slice(0, 7)}-01`;

function fail(stage, error) {
  throw new Error(`${stage} failed: ${error?.message ?? JSON.stringify(error)}`);
}

async function main() {
  const tenant = await db
    .from("tenants")
    .select("id, business_name, slug, currency_code")
    .eq("slug", tenantSlug)
    .maybeSingle();
  if (tenant.error) fail("tenant read", tenant.error);
  if (!tenant.data) throw new Error(`no business with slug ${tenantSlug}`);
  const tenantId = tenant.data.id;

  if (!tenant.data.currency_code) {
    const set = await db.from("tenants").update({ currency_code: CURRENCY }).eq("id", tenantId);
    if (set.error) fail("set business currency", set.error);
    console.log(`business currency was empty; set to ${CURRENCY}`);
  }

  // Repeatable: the fixed ids are the seed's own rows. Payments and expenses
  // are deleted and written again; the client and the two invoices are kept and
  // updated, because a sent or paid invoice is not deleted by the app.
  for (const [stage, table, column] of [
    ["delete seed payments", "customer_invoice_payments", "id"],
    ["delete seed expenses", "expenses", "id"],
  ]) {
    const done = await db
      .from(table)
      .delete()
      .eq("tenant_id", tenantId)
      .in(column, Object.values(IDS));
    if (done.error) fail(stage, done.error);
  }

  const contact = await db.from("contacts").upsert({
    id: IDS.contact,
    tenant_id: tenantId,
    name: "SEED Ana Screen",
    email: "ana.seed@example.com",
    lifecycle: "won",
    won_at: new Date(`${day(74)}T02:00:00.000Z`).toISOString(),
  }, { onConflict: "id" });
  if (contact.error) fail("upsert client", contact.error);

  const invoices = await db.from("customer_invoices").upsert([
    {
      id: IDS.invoiceOne,
      tenant_id: tenantId,
      number: "SEED-0001",
      contact_id: IDS.contact,
      issue_date: day(74),
      due_date: day(44),
      currency: CURRENCY,
      state: "paid",
      total_cents: 1200000,
      paid_at: new Date(`${day(20)}T02:00:00.000Z`).toISOString(),
      sent_at: new Date(`${day(74)}T02:00:00.000Z`).toISOString(),
    },
    {
      id: IDS.invoiceTwo,
      tenant_id: tenantId,
      number: "SEED-0002",
      contact_id: IDS.contact,
      issue_date: day(45),
      due_date: day(15),
      currency: CURRENCY,
      state: "sent",
      total_cents: 800000,
      sent_at: new Date(`${day(45)}T02:00:00.000Z`).toISOString(),
    },
  ], { onConflict: "id" });
  if (invoices.error) fail("upsert invoices", invoices.error);

  const payments = await db.from("customer_invoice_payments").insert([
    {
      id: IDS.paymentPaid,
      tenant_id: tenantId,
      invoice_id: IDS.invoiceOne,
      amount_cents: 1200000,
      paid_on: day(20),
      method: "bank_transfer",
      note: "SEED paid payment",
    },
    {
      id: IDS.paymentRefunded,
      tenant_id: tenantId,
      invoice_id: IDS.invoiceTwo,
      amount_cents: 800000,
      paid_on: day(10),
      method: "card",
      note: "SEED refunded payment",
      refunded_at: new Date(`${day(5)}T02:00:00.000Z`).toISOString(),
      refund_reason: "SEED refunded for the walk",
    },
  ]);
  if (payments.error) fail("insert payments", payments.error);

  const expenses = await db.from("expenses").insert([
    {
      id: IDS.expenseOne,
      tenant_id: tenantId,
      spent_on: day(9),
      paid_on: day(9),
      paid_to: "SEED Hosting Co",
      amount_cents: 150000,
      currency: CURRENCY,
      category: "hosting",
      note: "SEED hosting",
    },
    {
      id: IDS.expenseTwo,
      tenant_id: tenantId,
      spent_on: day(3),
      paid_on: day(3),
      paid_to: "SEED Software Co",
      amount_cents: 270000,
      currency: CURRENCY,
      category: "software",
      note: "SEED software",
    },
    // Two bills with no paid day: one due in nine days, one five days late.
    {
      id: IDS.rentSoon,
      tenant_id: tenantId,
      spent_on: day(-9),
      paid_on: null,
      paid_to: "SEED Rent Co",
      amount_cents: 1500000,
      currency: CURRENCY,
      category: "office",
      note: "SEED rent",
    },
    {
      id: IDS.rentLate,
      tenant_id: tenantId,
      spent_on: day(5),
      paid_on: null,
      paid_to: "SEED Rent Co",
      amount_cents: 1500000,
      currency: CURRENCY,
      category: "office",
      note: "SEED rent late",
    },
  ]);
  if (expenses.error) fail("insert expenses", expenses.error);

  const page = await db.rpc("list_payments_page", { p_tenant_id: tenantId, p_limit: 10, p_offset: 0 });
  if (page.error) fail("read the payments list", page.error);
  const strip = await db.rpc("payments_strip_summary", {
    p_tenant_id: tenantId,
    p_currency: CURRENCY,
    p_this_from: monthStart,
    p_this_to: today,
    p_last_from: null,
    p_last_to: null,
  });
  if (strip.error) fail("read the payments strip", strip.error);

  console.log(`made in ${tenant.data.business_name} (${tenantSlug}):`);
  console.log(`  1 client             SEED Ana Screen`);
  console.log(`  2 sent invoices      SEED-0001 due ${day(44)} paid, SEED-0002 due ${day(15)} sent`);
  console.log(`  1 paid payment       ₱12,000.00 on SEED-0001, paid ${day(20)}`);
  console.log(`  1 refunded payment   ₱8,000.00 on SEED-0002, refunded ${day(5)}`);
  console.log(`  2 expenses           hosting ₱1,500.00 ${day(9)}, software ₱2,700.00 ${day(3)}`);
  console.log(`  2 unpaid bills       rent ₱15,000.00 due ${day(-9)}, rent ₱15,000.00 due ${day(5)} (5 days late)`);
  console.log(`payments list    total ${page.data.total}, cents ${page.data.totalCents}`);
  console.log(`payments strip   count ${strip.data.count}, total cents ${strip.data.totalCents}`);
}

await main();
