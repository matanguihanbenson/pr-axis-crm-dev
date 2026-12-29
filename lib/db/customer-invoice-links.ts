import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { CustomerInvoiceState } from "@/lib/invoice-words";
import type { ModeId, ThemeId } from "@/lib/themes";
import {
  lineTotalCents,
  type QuoteLineView,
} from "@/lib/quotes-words";
import { query, type Result } from "./result";
import { paymentsEmbed, receivedOnly } from "./payment-refunds";

type Joined<T> = T | T[] | null;

function one<T>(value: Joined<T>): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

type LineRow = {
  id: string;
  description: string;
  quantity: number | string;
  unit_price_cents: number | string;
  amount_cents: number | string;
  position: number;
};

function invoiceLineViews(rows: LineRow[] | null): QuoteLineView[] {
  return (rows ?? [])
    .slice()
    .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
    .map((line) => ({
      id: line.id,
      description: line.description,
      quantity: Number(line.quantity),
      unitPriceCents: Number(line.unit_price_cents),
      position: line.position,
      lineTotalCents:
        line.amount_cents === null || line.amount_cents === undefined
          ? lineTotalCents(Number(line.quantity), Number(line.unit_price_cents))
          : Number(line.amount_cents),
    }));
}

/** The hand-marked paid day, else the newest payment time. */
function latestPaymentAt(
  paidAt: string | null,
  payments: Array<{ created_at: string | null }> | null,
): string | null {
  const times = (payments ?? [])
    .map((payment) => payment.created_at)
    .filter((value): value is string => Boolean(value))
    .sort();
  return times.length > 0 ? (times[times.length - 1] ?? null) : (paidAt ?? null);
}

type SendRow = {
  id: string;
  number: string;
  state: CustomerInvoiceState;
  token: string | null;
  contact_id: string | null;
  issue_date: string;
  due_date: string;
  currency: string;
  note: string | null;
  total_cents: number | string;
  paid_at: string | null;
  contact: Joined<{ name: string | null; email: string | null }>;
  company: Joined<{ name: string | null }>;
  payments: Array<{ amount_cents: number | string; created_at: string | null }> | null;
  tenant: Joined<{
    business_name: string | null;
    logo_url: string | null;
    theme: ThemeId | null;
    mode: ModeId | null;
    business_phone: string | null;
    contact_phone: string | null;
    contact_email: string | null;
    booking_link: string | null;
  }>;
  lines: LineRow[] | null;
};

export type CustomerInvoiceForSend = {
  id: string;
  number: string;
  state: CustomerInvoiceState;
  token: string | null;
  contactId: string | null;
  contactName: string | null;
  contactEmail: string | null;
  companyName: string | null;
  issueDate: string;
  dueDate: string;
  currency: string;
  note: string | null;
  totalCents: number;
  paidCents: number;
  owedCents: number;
  /** When the last payment landed, or the hand-marked paid day. */
  paidAt: string | null;
  brand: {
    businessName: string | null;
    logoUrl: string | null;
    theme: ThemeId | null;
    mode: ModeId | null;
    businessPhone: string | null;
    contactPhone: string | null;
    contactEmail: string | null;
    bookingLink: string | null;
  };
  lines: QuoteLineView[];
};

const sendSelect = (payments: string) =>
  `id, number, state, token, contact_id, issue_date, due_date, currency, note, total_cents, paid_at, contact:contacts(name, email), company:companies(name), payments:${payments}, tenant:tenants(business_name, logo_url, theme, mode, business_phone, contact_phone, contact_email, booking_link), lines:customer_invoice_lines(id, description, quantity, unit_price_cents, amount_cents, position)`;

/**
 * One invoice for the send path. It runs for one business and reads only that
 * business's invoice with its customer and lines.
 */
export async function getCustomerInvoiceForSend(
  admin: SupabaseClient,
  tenantId: string,
  id: string,
): Promise<Result<CustomerInvoiceForSend | null>> {
  const paymentColumns = await paymentsEmbed(admin, "amount_cents, created_at");
  const result = await query<SendRow | null>(() =>
    admin
      .from("customer_invoices")
      .select(sendSelect(paymentColumns))
      .eq("tenant_id", tenantId)
      .eq("id", id)
      .returns<SendRow>()
      .maybeSingle(),
  );
  if (!result.ok) return result;
  if (!result.data) return { ok: true, data: null };

  const row = result.data;
  const person = one(row.contact);
  const company = one(row.company);
  const tenant = one(row.tenant);
  const lines = invoiceLineViews(row.lines);
  const totalCents = Number(
    row.total_cents || lines.reduce((sum: number, line) => sum + line.lineTotalCents, 0),
  );
  const paidCents = receivedOnly(row.payments).reduce(
    (sum, payment) => sum + Number(payment.amount_cents),
    0,
  );
  const owedCents =
    row.state === "paid" || row.state === "void" ? 0 : Math.max(totalCents - paidCents, 0);
  return {
    ok: true,
    data: {
      id: row.id,
      number: row.number,
      state: row.state,
      token: row.token,
      contactId: row.contact_id,
      contactName: person?.name ?? null,
      contactEmail: person?.email ?? null,
      companyName: company?.name ?? null,
      issueDate: row.issue_date,
      dueDate: row.due_date,
      currency: row.currency,
      note: row.note,
      totalCents,
      paidCents,
      owedCents,
      paidAt: latestPaymentAt(row.paid_at, row.payments),
      brand: {
        businessName: tenant?.business_name ?? null,
        logoUrl: tenant?.logo_url ?? null,
        theme: tenant?.theme ?? null,
        mode: tenant?.mode ?? null,
        businessPhone: tenant?.business_phone ?? null,
        contactPhone: tenant?.contact_phone ?? null,
        contactEmail: tenant?.contact_email ?? null,
        bookingLink: tenant?.booking_link ?? null,
      },
      lines,
    },
  };
}

/**
 * Claim the one send for a draft invoice with a fresh token. The database
 * update is the lock: a second press or a racing press finds no row when the
 * state is no longer draft or the token is already set.
 */
export async function claimCustomerInvoiceSend(
  admin: SupabaseClient,
  tenantId: string,
  id: string,
  token: string,
): Promise<Result<boolean>> {
  return query<boolean>(async () => {
    const { data, error } = await admin
      .from("customer_invoices")
      .update({ token })
      .eq("tenant_id", tenantId)
      .eq("id", id)
      .eq("state", "draft")
      .is("token", null)
      .select("id");
    if (error) return { data: null, error };
    return { data: (data?.length ?? 0) === 1, error: null };
  });
}

/** Release a claimed token when the mail did not go out. */
export async function releaseCustomerInvoiceSend(
  admin: SupabaseClient,
  tenantId: string,
  id: string,
  token: string,
): Promise<void> {
  await admin
    .from("customer_invoices")
    .update({ token: null })
    .eq("tenant_id", tenantId)
    .eq("id", id)
    .eq("state", "draft")
    .eq("token", token);
}

/** Mark the claimed draft sent only when the token still matches. */
export async function markCustomerInvoiceSent(
  admin: SupabaseClient,
  tenantId: string,
  id: string,
  token: string,
  now: Date,
): Promise<Result<boolean>> {
  return query<boolean>(async () => {
    const { data, error } = await admin
      .from("customer_invoices")
      .update({ state: "sent", sent_at: now.toISOString() })
      .eq("tenant_id", tenantId)
      .eq("state", "draft")
      .eq("id", id)
      .eq("token", token)
      .select("id");
    if (error) return { data: null, error };
    return { data: (data?.length ?? 0) === 1, error: null };
  });
}

export type CustomerInvoiceTokenPayment = {
  paidOn: string;
  amountCents: number;
  balanceAfterCents: number;
};

export type CustomerInvoiceTokenView = {
  state: "open" | "paid" | "unknown";
  number: string | null;
  businessName: string | null;
  logoUrl: string | null;
  paymentInstructions: string | null;
  personName: string | null;
  issueDate: string | null;
  dueDate: string | null;
  currency: string | null;
  note: string | null;
  timeZone: string | null;
  totalCents: number;
  paidCents: number;
  owedCents: number;
  payments: CustomerInvoiceTokenPayment[];
  lines: QuoteLineView[];
};

const EMPTY_VIEW: CustomerInvoiceTokenView = {
  state: "unknown",
  number: null,
  businessName: null,
  logoUrl: null,
  paymentInstructions: null,
  personName: null,
  issueDate: null,
  dueDate: null,
  currency: null,
  note: null,
  timeZone: null,
  totalCents: 0,
  paidCents: 0,
  owedCents: 0,
  payments: [],
  lines: [],
};

type TokenPaymentRow = {
  amount_cents: number | string;
  paid_on: string;
  created_at: string | null;
};

type TokenRow = {
  number: string;
  state: CustomerInvoiceState;
  issue_date: string;
  due_date: string;
  currency: string;
  note: string | null;
  total_cents: number | string;
  contact: Joined<{ name: string | null }>;
  tenant: Joined<{
    business_name: string | null;
    logo_url: string | null;
    timezone: string | null;
    payment_instructions: string | null;
  }>;
  lines: LineRow[] | null;
  payments: TokenPaymentRow[] | null;
};

const tokenSelect = (payments: string) =>
  `id, number, state, token, contact_id, issue_date, due_date, currency, note, total_cents, paid_at, contact:contacts(name), lines:customer_invoice_lines(id, description, quantity, unit_price_cents, amount_cents, position), payments:${payments}, tenant:tenants(business_name, logo_url, timezone, payment_instructions)`;

/**
 * What the customer's link shows. The read runs with the service role client,
 * because the page has no sign-in: the token itself is the whole permission,
 * and a token that matches no sent or paid invoice of any business reads as
 * unknown. A void or draft invoice has no public page.
 */
export async function getCustomerInvoiceByToken(
  admin: SupabaseClient,
  token: string,
): Promise<Result<CustomerInvoiceTokenView>> {
  if (!/^[0-9a-f]{32,64}$/i.test(token)) return { ok: true, data: EMPTY_VIEW };
  const paymentColumns = await paymentsEmbed(admin, "amount_cents, paid_on, created_at");
  const row = await query<TokenRow | null>(() =>
    admin
      .from("customer_invoices")
      .select(tokenSelect(paymentColumns))
      .eq("token", token)
      .is("deleted_at", null)
      .in("state", ["sent", "paid"])
      .returns<TokenRow>()
      .maybeSingle(),
  );
  if (!row.ok) return row;
  if (!row.data) return { ok: true, data: EMPTY_VIEW };

  const data = row.data;
  const person = one(data.contact);
  const tenant = one(data.tenant);
  const lines = invoiceLineViews(data.lines);
  const totalCents = Number(
    data.total_cents || lines.reduce((sum: number, line) => sum + line.lineTotalCents, 0),
  );
  const rawPayments = (data.payments ?? []).map((payment, index) => ({
    amountCents: Number(payment.amount_cents),
    paidOn: payment.paid_on,
    createdAt: payment.created_at ?? `${payment.paid_on}T00:00:00.000Z`,
    index,
  }));
  rawPayments.sort(
    (a, b) =>
      a.paidOn.localeCompare(b.paidOn) ||
      a.createdAt.localeCompare(b.createdAt) ||
      a.index - b.index,
  );
  let runningPaid = 0;
  const payments = rawPayments
    .map((payment) => {
      runningPaid += payment.amountCents;
      return {
        paidOn: payment.paidOn,
        amountCents: payment.amountCents,
        balanceAfterCents: Math.max(totalCents - runningPaid, 0),
      };
    })
    .reverse();
  const paidCents = receivedOnly(rawPayments).reduce((sum, payment) => sum + payment.amountCents, 0);
  const owedCents = data.state === "paid" ? 0 : Math.max(totalCents - paidCents, 0);
  const instructions = tenant?.payment_instructions?.trim() ?? "";
  return {
    ok: true,
    data: {
      state: data.state === "paid" ? "paid" : "open",
      number: data.number,
      businessName: tenant?.business_name ?? null,
      logoUrl: tenant?.logo_url ?? null,
      paymentInstructions: instructions ? instructions : null,
      personName: person?.name ?? null,
      issueDate: data.issue_date,
      dueDate: data.due_date,
      currency: data.currency,
      note: data.note,
      timeZone: tenant?.timezone ?? null,
      totalCents,
      paidCents,
      owedCents,
      payments,
      lines,
    },
  };
}

/**
 * The saved link token for one invoice of one business. A draft with no token
 * yet reads null; another business's invoice is never returned.
 */
export async function getCustomerInvoiceLinkToken(
  admin: SupabaseClient,
  tenantId: string,
  id: string,
): Promise<Result<string | null>> {
  const row = await query<{ token: string | null } | null>(() =>
    admin
      .from("customer_invoices")
      .select("token")
      .eq("tenant_id", tenantId)
      .eq("id", id)
      .maybeSingle(),
  );
  if (!row.ok) return row;
  return { ok: true, data: row.data?.token ?? null };
}
