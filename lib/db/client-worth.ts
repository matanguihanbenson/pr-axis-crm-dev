import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { clientWorthBlock, type ClientWorthData, type ClientWorthInput } from "@/lib/client-worth";
import { groupClientTime } from "@/lib/db/reports-time-clients";
import { query, type Result } from "./result";
import { refundFilter, refundRuleReady } from "./payment-refunds";

type RawEntry = {
  minutes: number | null;
  contact_id: string | null;
  contact:
    | { id: string; name: string; hourly_rate_cents: number | null }
    | Array<{ id: string; name: string; hourly_rate_cents: number | null }>
    | null;
};

type RawPayment = {
  amount_cents: number;
  invoice:
    | { contact: { id: string; name: string } | Array<{ id: string; name: string }> | null }
    | Array<{ contact: { id: string; name: string } | Array<{ id: string; name: string }> | null }>
    | null;
};

function one<T>(value: T | T[] | null): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

async function readTimeEntries(
  supabase: SupabaseClient,
  tenantId: string,
  window: { from: string; to: string },
): Promise<
  Result<
    Array<{
      contactId: string;
      name: string;
      href: string;
      minutes: number;
      ownRate: number | null;
    }>
  >
> {
  const rows = await query<RawEntry[]>(() =>
    supabase
      .from("time_entries")
      .select(
        "minutes, contact_id, contact:contacts(id, name, hourly_rate_cents)",
      )
      .eq("tenant_id", tenantId)
      .not("minutes", "is", null)
      .not("contact_id", "is", null)
      .gte("spent_on", window.from)
      .lte("spent_on", window.to),
  );
  if (!rows.ok) return rows;
  const grouped = groupClientTime(
    rows.data.map((row) => {
      const contact = one(row.contact);
      return {
        minutes: row.minutes ?? 0,
        contactId: row.contact_id,
        contactName: contact?.name ?? null,
        contactRateCents: contact?.hourly_rate_cents ?? null,
        companyId: null,
        companyName: null,
      };
    }),
  );
  return {
    ok: true,
    data: grouped
      .filter((row) => row.key.startsWith("contact:"))
      .map((row) => ({
        contactId: row.key.slice("contact:".length),
        name: row.name,
        href: row.href,
        minutes: row.minutes,
        ownRate: row.ownRate,
      })),
  };
}

async function readPaidByClient(
  supabase: SupabaseClient,
  tenantId: string,
  window: { from: string; to: string },
): Promise<
  Result<{ paid: Map<string, number>; names: Map<string, string> }>
> {
  const rows = await query<RawPayment[]>(async () => {
    const request = await refundFilter(
      await refundRuleReady(supabase),
      supabase
        .from("customer_invoice_payments")
        .select("amount_cents, invoice:customer_invoices(contact:contacts(id, name))")
        .eq("tenant_id", tenantId)
        .gte("paid_on", window.from)
        .lte("paid_on", window.to),
    );
    return request;
  });
  if (!rows.ok) return rows;
  const paid = new Map<string, number>();
  const names = new Map<string, string>();
  for (const row of rows.data) {
    const invoice = one(row.invoice);
    const contact = one(invoice?.contact ?? null);
    if (!contact) continue;
    paid.set(contact.id, (paid.get(contact.id) ?? 0) + row.amount_cents);
    names.set(contact.id, contact.name);
  }
  return { ok: true, data: { paid, names } };
}

/**
 * The 90 day comparison: payments each client made, and the hours logged for
 * them valued at the client's own rate or the business rate. Two bounded reads,
 * one for the money and one for the time, and none per row.
 */
export async function getClientWorth(
  supabase: SupabaseClient,
  tenantId: string,
  window: { from: string; to: string },
  options: { hourlyRateCents?: number | null; currency?: string | null } = {},
): Promise<Result<ClientWorthData>> {
  const [time, money] = await Promise.all([
    readTimeEntries(supabase, tenantId, window),
    readPaidByClient(supabase, tenantId, window),
  ]);
  if (!time.ok) return time;
  if (!money.ok) return money;

  const inputs: ClientWorthInput[] = time.data.map((row) => ({
    contactId: row.contactId,
    name: row.name,
    href: row.href,
    paidCents: money.data.paid.get(row.contactId) ?? 0,
    minutes: row.minutes,
    rateCents: row.ownRate ?? options.hourlyRateCents ?? null,
  }));

  // A client that paid but logged no time in the window still earns a row.
  for (const [contactId, paidCents] of money.data.paid) {
    if (inputs.some((input) => input.contactId === contactId)) continue;
    inputs.push({
      contactId,
      name: money.data.names.get(contactId) ?? "",
      href: `/contacts/${contactId}`,
      paidCents,
      minutes: 0,
      rateCents: options.hourlyRateCents ?? null,
    });
  }

  return {
    ok: true,
    data: clientWorthBlock(inputs, window, options.currency ?? null),
  };
}
