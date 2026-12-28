import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildClientDocuments,
  isClientToken,
  stillToPayCents,
  type ClientInvoice,
  type ClientPageView,
  type ClientProject,
  type ClientQuote,
} from "@/lib/client-page";
import { paymentsEmbed, receivedOnly } from "./payment-refunds";
import { PROJECT_STAGE_LABEL, isProjectStage } from "@/lib/projects";
import { query, type Result } from "./result";

function todayIn(timeZone: string, now: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

type Joined<T> = T | T[] | null;

function one<T>(value: Joined<T>): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

type TenantRow = {
  business_name: string | null;
  logo_url: string | null;
  currency_code: string | null;
  timezone: string | null;
};

type TokenRow = {
  id: string;
  name: string;
  tenant_id: string;
  client_token: string;
  tenant: Joined<TenantRow>;
};

const TOKEN_SELECT =
  "id, name, tenant_id, client_token, tenant:tenants(business_name, logo_url, currency_code, timezone)";

type QuoteRow = {
  id: string;
  number: string;
  status: string;
  valid_until: string | null;
  sent_at: string | null;
  answer_source: string | null;
  created_at: string;
  token: string | null;
  lines: Array<{ quantity: number | string; unit_price_cents: number | string }> | null;
};

const QUOTE_SELECT =
  "id, number, status, valid_until, sent_at, answer_source, created_at, token, lines:quote_lines(quantity, unit_price_cents)";

type InvoiceRow = {
  id: string;
  number: string;
  issue_date: string;
  state: string;
  total_cents: number | string;
  token: string | null;
  payments: Array<{ amount_cents: number | string; refunded_at?: string | null }> | null;
};

function invoiceSelect(payments: string): string {
  return `id, number, issue_date, state, total_cents, token, payments:${payments}`;
}

type ProjectRow = {
  id: string;
  name: string;
  stage: string;
  start_date: string | null;
  due_date: string | null;
};

const PROJECT_SELECT = "id, name, stage, start_date, due_date";

/**
 * The contact, and only that contact's rows, behind one token. The token is the
 * whole permission, so this read runs with the service role client. A quote,
 * invoice or project is read only when the token's own business and contact
 * carry it, and only in a state a customer may see.
 */
export async function getClientPageByToken(
  admin: SupabaseClient,
  token: string,
  options: { page?: string | number | null; today?: string } = {},
): Promise<Result<ClientPageView | null>> {
  if (!isClientToken(token)) return { ok: true, data: null };

  const contact = await query<TokenRow | null>(() =>
    admin.from("contacts").select(TOKEN_SELECT).eq("client_token", token).maybeSingle<TokenRow>(),
  );
  if (!contact.ok) return contact;
  if (!contact.data) return { ok: true, data: null };

  const row = contact.data;
  const tenantId = row.tenant_id;
  const contactId = row.id;

  const payments = await paymentsEmbed(admin);
  const [quotes, invoices, projects] = await Promise.all([
    query<QuoteRow[]>(() =>
      admin
        .from("quotes")
        .select(QUOTE_SELECT)
        .eq("tenant_id", tenantId)
        .is("deleted_at", null)
        .eq("contact_id", contactId)
        .in("status", ["sent", "accepted", "declined", "expired"])
        .order("created_at", { ascending: false })
        .limit(100),
    ),
    query<InvoiceRow[]>(() =>
      admin
        .from("customer_invoices")
        .select(invoiceSelect(payments))
        .eq("tenant_id", tenantId)
        .is("deleted_at", null)
        .eq("contact_id", contactId)
        .in("state", ["sent", "paid", "void"])
        .order("issue_date", { ascending: false })
        .limit(100)
        .returns<InvoiceRow[]>(),
    ),
    query<ProjectRow[]>(() =>
      admin
        .from("projects")
        .select(PROJECT_SELECT)
        .eq("tenant_id", tenantId)
        .is("deleted_at", null)
        .eq("contact_id", contactId)
        .in("stage", ["plan", "in_progress", "review"])
        .order("due_date", { ascending: true, nullsFirst: false })
        .limit(100),
    ),
  ]);
  if (!quotes.ok) return quotes;
  if (!invoices.ok) return invoices;
  if (!projects.ok) return projects;

  const tenant = one(row.tenant);
  const timeZone = tenant?.timezone ?? "UTC";

  const quoteViews: ClientQuote[] = quotes.data.map((quote) => ({
    id: quote.id,
    number: quote.number,
    date: quote.created_at,
    totalCents: (quote.lines ?? []).reduce(
      (sum, line) => sum + Math.round(Number(line.quantity) * Number(line.unit_price_cents)),
      0,
    ),
    href: quote.token ? `/q/${quote.token}` : null,
  }));

  const invoiceViews: ClientInvoice[] = invoices.data.map((invoice) => {
    const totalCents = Number(invoice.total_cents);
    const paidCents =
      invoice.state === "paid"
        ? totalCents
        : receivedOnly(invoice.payments).reduce(
            (sum, payment) => sum + Number(payment.amount_cents),
            0,
          );
    return {
      id: invoice.id,
      number: invoice.number,
      date: invoice.issue_date,
      totalCents,
      paidCents,
      owedCents:
        invoice.state === "paid" || invoice.state === "void"
          ? 0
          : Math.max(totalCents - paidCents, 0),
      href: invoice.token ? `/i/${invoice.token}` : null,
    };
  });

  // The combined list reuses these two batched reads: one quote read and one
  // invoice read for the whole page, with no query per row or per page.
  const documents = buildClientDocuments({
    quotes: quotes.data,
    invoices: invoices.data,
    today: options.today ?? todayIn(timeZone),
    timeZone,
    token,
    page: options.page,
  });

  const projectViews: ClientProject[] = projects.data.map((project) => ({
    id: project.id,
    name: project.name,
    stageWords: isProjectStage(project.stage) ? PROJECT_STAGE_LABEL[project.stage] : project.stage,
    date: project.due_date ?? project.start_date,
  }));

  return {
    ok: true,
    data: {
      personName: row.name,
      businessName: tenant?.business_name ?? "",
      logoUrl: tenant?.logo_url ?? null,
      currency: tenant?.currency_code ?? null,
      timeZone,
      quotes: quoteViews,
      invoices: invoiceViews,
      projects: projectViews,
      documents,
      stillToPayCents: stillToPayCents(invoiceViews),
    },
  };
}

/** The saved token of one contact of one business, or null. */
export async function getClientPageToken(
  client: SupabaseClient,
  tenantId: string,
  contactId: string,
): Promise<Result<string | null>> {
  const row = await query<{ client_token: string | null } | null>(() =>
    client
      .from("contacts")
      .select("client_token")
      .eq("tenant_id", tenantId)
      .eq("id", contactId)
      .maybeSingle(),
  );
  if (!row.ok) return row;
  return { ok: true, data: row.data?.client_token ?? null };
}

/**
 * Keep the token the contact already has, or claim a new one. The write only
 * fills a null token, so two presses cannot leave a contact with two pages and
 * a second press returns the token the first one wrote.
 */
export async function saveClientPageToken(
  client: SupabaseClient,
  tenantId: string,
  contactId: string,
  token: string,
): Promise<Result<string | null>> {
  const written = await query<string | null>(async () => {
    const { data, error } = await client
      .from("contacts")
      .update({ client_token: token })
      .eq("tenant_id", tenantId)
      .eq("id", contactId)
      .is("client_token", null)
      .select("client_token");
    if (error) return { data: null, error };
    const row = (data ?? [])[0] as { client_token: string | null } | undefined;
    return { data: row?.client_token ?? null, error: null };
  });
  if (!written.ok) return written;
  if (written.data) return { ok: true, data: written.data };
  return getClientPageToken(client, tenantId, contactId);
}

/** Turn the page off: the old token stops matching, and nothing else moves. */
export async function clearClientPageToken(
  client: SupabaseClient,
  tenantId: string,
  contactId: string,
): Promise<Result<boolean>> {
  return query<boolean>(async () => {
    const { data, error } = await client
      .from("contacts")
      .update({ client_token: null })
      .eq("tenant_id", tenantId)
      .eq("id", contactId)
      .select("id");
    if (error) return { data: null, error };
    return { data: (data?.length ?? 0) === 1, error: null };
  });
}
