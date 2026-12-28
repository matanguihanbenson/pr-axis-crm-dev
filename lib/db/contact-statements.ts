import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildContactStatement,
  isStatementToken,
  type ContactStatement,
  type ContactStatementInvoiceInput,
} from "@/lib/contact-statement";
import { todayIn } from "@/lib/db/quotes";
import { paymentsEmbed } from "./payment-refunds";
import { query, type Result } from "./result";

type Joined<T> = T | T[] | null;

function one<T>(value: Joined<T>): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

type StatementTenantRow = {
  business_name: string | null;
  logo_url: string | null;
  currency_code: string | null;
  timezone: string | null;
};

type StatementContactRow = {
  id: string;
  name: string;
  tenant_id: string;
  tenant: Joined<StatementTenantRow>;
};

type RawStatementInvoice = ContactStatementInvoiceInput & {
  tenant_id?: string;
  contact_id?: string;
};

const CONTACT_SELECT =
  "id, name, tenant_id, tenant:tenants(business_name, logo_url, currency_code, timezone)";
const TOKEN_CONTACT_SELECT = `id, name, tenant_id, statement_token, tenant:tenants(business_name, logo_url, currency_code, timezone)`;
function invoiceSelect(payments: string): string {
  return `id, number, state, issue_date, due_date, currency, total_cents, token, created_at, payments:${payments}`;
}

async function readStatement(
  supabase: SupabaseClient,
  contact: StatementContactRow,
  today: string,
  publicView: boolean,
): Promise<Result<ContactStatement>> {
  const tenant = one(contact.tenant);
  const tenantId = contact.tenant_id;
  const contactId = contact.id;
  const payments = await paymentsEmbed(supabase);
  const invoices = await query<RawStatementInvoice[]>(() =>
    supabase
      .from("customer_invoices")
      .select(invoiceSelect(payments))
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .eq("contact_id", contactId)
      .eq("state", "sent")
      .order("issue_date", { ascending: true })
      .order("created_at", { ascending: true })
      .returns<RawStatementInvoice[]>(),
  );
  if (!invoices.ok) return invoices;

  return {
    ok: true,
    data: buildContactStatement({
      contactName: contact.name,
      businessName: tenant?.business_name ?? "",
      logoUrl: tenant?.logo_url ?? null,
      currency: tenant?.currency_code ?? null,
      today,
      publicView,
      rows: invoices.data ?? [],
    }),
  };
}

/**
 * The signed-in business's statement for one contact. The contact id is scoped
 * to the signed-in tenant, so a contact from another business reads null.
 */
export async function getContactStatement(
  supabase: SupabaseClient,
  tenantId: string,
  contactId: string,
  today: string,
): Promise<Result<ContactStatement | null>> {
  const contact = await query<StatementContactRow | null>(() =>
    supabase
      .from("contacts")
      .select(CONTACT_SELECT)
      .eq("tenant_id", tenantId)
      .eq("id", contactId)
      .maybeSingle<StatementContactRow>(),
  );
  if (!contact.ok) return contact;
  if (!contact.data) return { ok: true, data: null };

  const statement = await readStatement(supabase, contact.data, today, false);
  if (!statement.ok) return statement;
  return { ok: true, data: statement.data };
}

/**
 * The customer's statement behind one token. The token is the whole
 * permission, so this read runs with the service role client: it reads only
 * the contact that owns the token and that contact's own sent invoices.
 */
export async function getContactStatementByToken(
  admin: SupabaseClient,
  token: string,
): Promise<Result<ContactStatement | null>> {
  if (!isStatementToken(token)) return { ok: true, data: null };

  const contact = await query<StatementContactRow | null>(() =>
    admin
      .from("contacts")
      .select(TOKEN_CONTACT_SELECT)
      .eq("statement_token", token).maybeSingle<StatementContactRow>(),
  );
  if (!contact.ok) return contact;
  if (!contact.data) return { ok: true, data: null };

  const tenant = one(contact.data.tenant);
  const today = todayIn(tenant?.timezone ?? "Asia/Manila");
  const statement = await readStatement(admin, contact.data, today, true);
  if (!statement.ok) return statement;
  return { ok: true, data: statement.data };
}

export async function getContactStatementToken(
  client: SupabaseClient,
  tenantId: string,
  contactId: string,
): Promise<Result<string | null>> {
  const row = await query<{ statement_token: string | null } | null>(() =>
    client
      .from("contacts")
      .select("statement_token")
      .eq("tenant_id", tenantId)
      .eq("id", contactId)
      .maybeSingle(),
  );
  if (!row.ok) return row;
  return { ok: true, data: row.data?.statement_token ?? null };
}

/**
 * Keep the token the contact already has, or claim a new one. The write only
 * fills a null token, so two presses cannot leave a contact with two links.
 */
export async function saveContactStatementToken(
  client: SupabaseClient,
  tenantId: string,
  contactId: string,
  token: string,
): Promise<Result<string | null>> {
  const written = await query<string | null>(async () => {
    const { data, error } = await client
      .from("contacts")
      .update({ statement_token: token })
      .eq("tenant_id", tenantId)
      .eq("id", contactId)
      .is("statement_token", null)
      .select("statement_token");
    if (error) return { data: null, error };
    const row = (data ?? [])[0] as { statement_token: string | null } | undefined;
    return { data: row?.statement_token ?? null, error: null };
  });
  if (!written.ok) return written;
  if (written.data) return { ok: true, data: written.data };
  return getContactStatementToken(client, tenantId, contactId);
}

/** Turn the link off: the old token stops matching, and nothing else moves. */
export async function clearContactStatementToken(
  client: SupabaseClient,
  tenantId: string,
  contactId: string,
): Promise<Result<boolean>> {
  return query<boolean>(async () => {
    const { data, error } = await client
      .from("contacts")
      .update({ statement_token: null })
      .eq("tenant_id", tenantId)
      .eq("id", contactId)
      .select("id");
    if (error) return { data: null, error };
    return { data: (data?.length ?? 0) === 1, error: null };
  });
}
