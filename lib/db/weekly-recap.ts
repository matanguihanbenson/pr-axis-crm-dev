import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, zonedTimeToUtc } from "@/lib/booking";
import { quoteTotalCents } from "@/lib/quotes-words";
import { quoteWaitingOr } from "./quotes";
import { getReportOwed } from "./reports-owed";
import { query, queryPage, type Result } from "./result";
import type { RecapNumbers } from "@/lib/weekly-recap";

/**
 * The data behind the Monday recap email. Every number comes from the rule the
 * page for it already uses, so the email and the page cannot disagree:
 *
 * - new leads: the Leads page filter (`contacts`, not deleted, not archived,
 *   lifecycle lead or later, created inside the week) from `leads-content.ts`;
 * - quotes sent, quotes accepted and their total: the Reports rule in
 *   `getReports` (`quotes.sent_at` inside the week, `status = accepted`, value
 *   from `quoteTotalCents` over the lines);
 * - quotes waiting on a reply: the Quotes page waiting filter
 *   (`quoteWaitingOr` in `lib/db/quotes.ts`), read for today;
 * - money paid: the Reports "Money in" rule (`customer_invoice_payments`
 *   by `paid_on` inside the week);
 * - still owed and late invoices: `reports_owed`, the same function the Owed
 *   to you tab reads;
 * - tasks due: the Tasks rule (`status = open`, not deleted), counted by
 *   `taskGroup` over the seven days ahead.
 */

export type RecapBusiness = {
  id: string;
  business_name: string;
  slug: string;
  timezone: string;
  currency_code: string | null;
  recap_enabled: boolean;
  last_recap_week: string | null;
};

const BUSINESS_COLUMNS =
  "id, business_name, slug, timezone, currency_code, recap_enabled, last_recap_week";

export async function readRecapEnabled(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<Result<boolean>> {
  const row = await query<{ recap_enabled: boolean }>(() =>
    supabase.from("tenants").select("recap_enabled").eq("id", tenantId).maybeSingle<{ recap_enabled: boolean }>(),
  );
  if (!row.ok) return row;
  return { ok: true, data: row.data?.recap_enabled !== false };
}

export async function setRecapEnabled(
  supabase: SupabaseClient,
  tenantId: string,
  enabled: boolean,
): Promise<Result<boolean>> {
  const saved = await query<{ id: string }[]>(() =>
    supabase.from("tenants").update({ recap_enabled: enabled }).eq("id", tenantId).select("id"),
  );
  if (!saved.ok) return saved;
  return { ok: true, data: saved.data.length > 0 };
}

/**
 * Every business that has not turned the recap off. The cron has no session,
 * so this is a service-role read across businesses on purpose: it is the work
 * list of the Monday send, and each business is read and sent on its own.
 */
export async function listRecapBusinesses(admin: SupabaseClient): Promise<Result<RecapBusiness[]>> {
  return query<RecapBusiness[]>(() =>
    admin
      .from("tenants")
      .select(BUSINESS_COLUMNS)
      .eq("recap_enabled", true)
      .eq("status", "active")
      .order("created_at", { ascending: true })
      .returns<RecapBusiness[]>(),
  );
}

/** One business by id, for the cron. A service-role read with the id filter. */
export async function readRecapBusiness(
  admin: SupabaseClient,
  tenantId: string,
): Promise<Result<RecapBusiness | null>> {
  return query<RecapBusiness | null>(() =>
    admin.from("tenants").select(BUSINESS_COLUMNS).eq("id", tenantId).maybeSingle<RecapBusiness>(),
  );
}

/**
 * The owner's sign-in address. The recap goes to the owner of the business.
 * A service-role read of the membership row, then the auth record for the mail.
 */
export async function readOwnerEmail(
  admin: SupabaseClient,
  tenantId: string,
): Promise<Result<string | null>> {
  const member = await query<{ user_id: string }>(() =>
    admin
      .from("tenant_members")
      .select("user_id")
      .eq("tenant_id", tenantId)
      .eq("role", "client_admin")
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle<{ user_id: string }>(),
  );
  if (!member.ok) return member;
  if (!member.data?.user_id) return { ok: true, data: null };

  const found = await admin.auth.admin.getUserById(member.data.user_id);
  if (found.error) return { ok: true, data: null };
  return { ok: true, data: found.data.user?.email ?? null };
}

/**
 * Claim this week's send. The update only matches a row that has not sent for
 * this week or a later week, so two runs cannot both send. A refused send keeps
 * the value, so a limit never turns into a retry loop.
 */
export async function claimRecapWeek(
  admin: SupabaseClient,
  tenantId: string,
  weekStart: string,
): Promise<Result<boolean>> {
  const claimed = await query<{ id: string }[]>(() =>
    admin
      .from("tenants")
      .update({ last_recap_week: weekStart })
      .eq("id", tenantId)
      .eq("recap_enabled", true)
      .or(`last_recap_week.is.null,last_recap_week.lt.${weekStart}`)
      .select("id"),
  );
  if (!claimed.ok) return claimed;
  return { ok: true, data: claimed.data.length > 0 };
}

type QuoteRow = {
  status: string;
  lines: Array<{ quantity: number | string | null; unit_price_cents: number | string | null }> | null;
};

const weekPayments = (admin: SupabaseClient, tenantId: string, from: string, to: string) =>
  query<{ amount_cents: number | string }[]>(() =>
    admin
      .from("customer_invoice_payments")
      .select("amount_cents")
      .eq("tenant_id", tenantId)
      .gte("paid_on", from)
      .lte("paid_on", to),
  );

const weekQuotes = (admin: SupabaseClient, tenantId: string, startIso: string, endIso: string) =>
  query<QuoteRow[]>(() =>
    admin
      .from("quotes")
      .select("status, lines:quote_lines(quantity, unit_price_cents)")
      .eq("tenant_id", tenantId)
      .gte("sent_at", startIso)
      .lt("sent_at", endIso),
  );

const weekLeads = (admin: SupabaseClient, tenantId: string, startIso: string, endIso: string) =>
  queryPage<{ id: string }>(() =>
    admin
      .from("contacts")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .is("archived_at", null)
      .in("lifecycle", ["lead", "later"])
      .gte("created_at", startIso)
      .lt("created_at", endIso),
  );

/** Sent and not answered or ended, the Quotes page waiting filter. */
const waitingQuotes = (admin: SupabaseClient, tenantId: string, today: string) =>
  queryPage<{ id: string }>(() =>
    admin
      .from("quotes")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .eq("status", "sent")
      .or(quoteWaitingOr(today)),
  );

/** Tasks due from today to seven days ahead, open only. */
const weekAheadTasks = (admin: SupabaseClient, tenantId: string, today: string) =>
  queryPage<{ id: string }>(() =>
    admin
      .from("tasks")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .eq("status", "open")
      .gte("due_date", today)
      .lte("due_date", addDays(today, 7)),
  );

export async function readRecapNumbers(
  admin: SupabaseClient,
  business: RecapBusiness,
  range: { from: string; to: string; weekStart: string },
  today: string,
): Promise<Result<RecapNumbers>> {
  const timeZone = business.timezone || "Asia/Manila";
  const startIso = zonedTimeToUtc(range.from, "00:00", timeZone).toISOString();
  const endIso = zonedTimeToUtc(addDays(range.to, 1), "00:00", timeZone).toISOString();

  const [leads, quotes, waiting, payments, owed, tasks] = await Promise.all([
    weekLeads(admin, business.id, startIso, endIso),
    weekQuotes(admin, business.id, startIso, endIso),
    waitingQuotes(admin, business.id, today),
    weekPayments(admin, business.id, range.from, range.to),
    getReportOwed(admin, business.id, { today, limit: 1 }),
    weekAheadTasks(admin, business.id, today),
  ]);
  if (!leads.ok) return leads;
  if (!quotes.ok) return quotes;
  if (!waiting.ok) return waiting;
  if (!payments.ok) return payments;
  if (!owed.ok) return owed;
  if (!tasks.ok) return tasks;

  let quotesAccepted = 0;
  let acceptedValueCents = 0;
  for (const quote of quotes.data) {
    if (quote.status !== "accepted") continue;
    quotesAccepted += 1;
    acceptedValueCents += quoteTotalCents(
      (quote.lines ?? []).map((line) => ({
        description: "",
        quantity: Number(line.quantity ?? 0),
        unitPriceCents: Math.round(Number(line.unit_price_cents ?? 0)),
      })),
    );
  }

  const moneyPaidCents = payments.data.reduce(
    (sum, payment) => sum + Math.round(Number(payment.amount_cents ?? 0)),
    0,
  );

  return {
    ok: true,
    data: {
      newLeads: leads.data.total,
      quotesSent: quotes.data.length,
      quotesAccepted,
      quotesWaiting: waiting.data.total,
      acceptedValueCents,
      moneyPaidCents,
      stillOwedCents: owed.data.owedCents,
      lateCount: owed.data.lateCount,
      lateCents: owed.data.lateCents,
      tasksDue: tasks.data.total,
    },
  };
}
