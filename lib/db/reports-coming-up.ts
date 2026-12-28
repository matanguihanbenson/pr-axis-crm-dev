import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildComingUp,
  COMING_UP_DAYS,
  dueInvoiceItems,
  repeatItems,
  unpaidBillItems,
  type ComingUpItem,
} from "@/lib/reports-coming-up";
import { repeatNextDate } from "@/lib/invoice-repeats";
import { addDays } from "@/lib/booking";
import { paymentsEmbed } from "./payment-refunds";
import { query, type Result } from "./result";

type RawInvoice = {
  due_date: string;
  total_cents: number | string;
  currency: string | null;
  contact: { name: string | null } | Array<{ name: string | null }> | null;
  payments: Array<{
    amount_cents: number | string;
    refunded_at?: string | null;
  }> | null;
};

type RawBill = {
  spent_on: string;
  paid_to: string;
  amount_cents: number | string;
  currency: string;
  note: string | null;
};

type RawUnpaid = {
  id: string;
  spent_on: string;
  paid_to: string;
  amount_cents: number | string;
  currency: string;
  note: string | null;
};

type RawRepeat = {
  id: string;
  customer_name: string;
  next_date: string;
  total_cents: number | string;
  currency: string;
};

function oneName(value: RawInvoice["contact"]): string | null {
  if (!value) return null;
  return (Array.isArray(value) ? value[0] : value)?.name ?? null;
}

/**
 * The next 30 days, read from the records that already hold them: sent invoices
 * due in the window, with the payment rows that decide their balance, and the
 * monthly expense repeats whose next copy falls in the window.
 */
export async function getReportsComingUp(
  supabase: SupabaseClient,
  tenantId: string,
  options: {
    today: string;
    currency: string | null;
    invoices: boolean;
    bills: boolean;
    repeats: boolean;
  },
): Promise<Result<ReturnType<typeof buildComingUp>>> {
  const by = addDays(options.today, COMING_UP_DAYS);

  const invoices = options.invoices
    ? await query<RawInvoice[]>(async () => {
        const payments = await paymentsEmbed(supabase);
        const { data, error } = await supabase
          .from("customer_invoices")
          .select(`due_date, total_cents, currency, contact:contacts(name), payments:${payments}`)
          .eq("tenant_id", tenantId)
          .eq("state", "sent")
          .is("deleted_at", null)
          .gte("due_date", options.today)
          .lte("due_date", by)
          .returns<RawInvoice[]>();
        return { data: (data as RawInvoice[] | null) ?? [], error };
      })
    : null;
  if (invoices && !invoices.ok) return invoices;

  const repeats = options.repeats
    ? await query<RawRepeat[]>(() =>
        supabase
          .from("customer_invoice_repeats")
          .select("id, customer_name, next_date, total_cents, currency")
          .eq("tenant_id", tenantId)
          .eq("state", "active")
          .gte("next_date", options.today)
          .lte("next_date", by)
          .returns<RawRepeat[]>(),
      )
    : null;
  if (repeats && !repeats.ok) return repeats;

  const unpaid = options.bills
    ? await query<RawUnpaid[]>(() =>
        supabase
          .from("expenses")
          .select("id, spent_on, paid_to, amount_cents, currency, note")
          .eq("tenant_id", tenantId)
          .is("paid_on", null)
          .gt("spent_on", options.today)
          .lte("spent_on", by)
          .returns<RawUnpaid[]>(),
      )
    : null;
  if (unpaid && !unpaid.ok) return unpaid;

  const bills = options.bills
    ? await query<RawBill[]>(() =>
        supabase
          .from("expenses")
          .select("spent_on, paid_to, amount_cents, currency, note")
          .eq("tenant_id", tenantId)
          .eq("repeat_monthly", true)
          .is("repeat_source_id", null)
          .is("repeat_stopped_at", null)
          .returns<RawBill[]>(),
      )
    : null;
  if (bills && !bills.ok) return bills;

  const window = { today: options.today, by, currency: options.currency };
  const seenBills = new Set<string>();
  const inItems: ComingUpItem[] = [
    ...dueInvoiceItems(
      (invoices?.data ?? []).map((invoice) => ({
        name: oneName(invoice.contact) ?? "No client",
        cents: Math.max(
          Math.round(Number(invoice.total_cents) || 0) -
            (invoice.payments ?? [])
              .filter((payment) => !payment.refunded_at)
              .reduce(
                (sum, payment) =>
                  sum + Math.max(0, Math.round(Number(payment.amount_cents) || 0)),
                0,
              ),
          0,
        ),
        dueDate: invoice.due_date,
        currency: invoice.currency ?? "",
      })),
      window,
    ),
    ...repeatItems(
      (repeats?.data ?? []).map((repeat) => ({
        id: repeat.id,
        name: repeat.customer_name.trim() || "No client",
        cents: Math.max(0, Math.round(Number(repeat.total_cents) || 0)),
        currency: repeat.currency,
        nextDate: repeat.next_date,
      })),
      { ...window, seen: seenBills },
    ),
  ];

  const outItems: ComingUpItem[] = [];
  let foreignBills = 0;
  outItems.push(
    ...unpaidBillItems(
      (unpaid?.data ?? []).map((bill) => ({
        id: bill.id,
        name: bill.note?.trim() || bill.paid_to,
        cents: Math.max(0, Math.round(Number(bill.amount_cents) || 0)),
        currency: bill.currency,
        day: bill.spent_on,
      })),
      { today: options.today, by, currency: options.currency, seen: seenBills },
    ),
  );
  const foreignUnpaid = (unpaid?.data ?? []).filter((bill) => {
    if (!code) return false;
    if (bill.currency.trim().toUpperCase() === code) return false;
    if (bill.spent_on <= options.today || bill.spent_on > by) return false;
    return true;
  }).length;
  foreignBills += foreignUnpaid;
  const code = (options.currency ?? "").trim().toUpperCase();
  for (const bill of bills?.data ?? []) {
    if (code && bill.currency.trim().toUpperCase() !== code) {
      foreignBills += 1;
      continue;
    }
    // The next copy is the first monthly period on or after today, with the
    // same day-of-month rule the repeat job uses.
    let day = bill.spent_on;
    for (let step = 0; day < options.today && step < 240; step += 1) {
      day = repeatNextDate("monthly", day, bill.spent_on);
    }
    if (day > by) continue;
    outItems.push({
      name: bill.note?.trim() || bill.paid_to,
      cents: Math.max(0, Math.round(Number(bill.amount_cents) || 0)),
      day,
      daysLate: 0,
    });
  }

  return {
    ok: true,
    data: buildComingUp({
      in: inItems,
      out: outItems,
      by,
      currency: options.currency,
      foreignBills,
    }),
  };
}
