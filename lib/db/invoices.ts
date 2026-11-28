import "server-only";

import { AppError } from "@/lib/errors";
import {
  formatAmount,
  INVOICE_STATUS_LABEL,
  type Invoice,
  type PaymentMethod,
} from "@/lib/invoices";
import { sendPlatformMessage } from "@/lib/providers/platform";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { query, type Result } from "./result";

export type { Invoice, PaymentMethod };
export { formatAmount, INVOICE_STATUS_LABEL, PAYMENT_METHODS } from "@/lib/invoices";

export async function listTenantInvoices(tenantId: string): Promise<Result<Invoice[]>> {
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: new AppError("CRM_CONFIG_MISSING") };

  return query<Invoice[]>(
    () =>
      admin
        .from("invoices")
        .select(
          "id, number, amount, currency, status, due_date, paid_at, payment_method, note, created_at",
        )
        .eq("tenant_id", tenantId)
        .order("created_at", { ascending: false }),
    "CRM_INVOICE_NOT_FOUND",
  );
}

type Contact = { business_name: string; contact_email: string | null };

async function readTenant(tenantId: string): Promise<Result<Contact>> {
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: new AppError("CRM_CONFIG_MISSING") };

  const tenant = await query<Contact | null>(
    () =>
      admin
        .from("tenants")
        .select("business_name, contact_email")
        .eq("id", tenantId)
        .maybeSingle<Contact>(),
    "CRM_TENANT_NOT_FOUND",
  );
  if (!tenant.ok) return tenant;
  if (!tenant.data) return { ok: false, error: new AppError("CRM_TENANT_NOT_FOUND") };
  return { ok: true, data: tenant.data };
}

function requireEmail(tenant: Contact): string {
  if (!tenant.contact_email) {
    throw new AppError("CRM_VALIDATION_FAILED", {
      detail: { field: "contactEmail", reason: "This client has no contact email on file." },
    });
  }
  return tenant.contact_email;
}

async function readInvoice(tenantId: string, invoiceId: string): Promise<Result<Invoice>> {
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: new AppError("CRM_CONFIG_MISSING") };

  const invoice = await query<Invoice | null>(
    () =>
      admin
        .from("invoices")
        .select(
          "id, number, amount, currency, status, due_date, paid_at, payment_method, note, created_at",
        )
        .eq("tenant_id", tenantId)
        .eq("id", invoiceId)
        .maybeSingle<Invoice>(),
    "CRM_INVOICE_NOT_FOUND",
  );
  if (!invoice.ok) return invoice;
  if (!invoice.data) return { ok: false, error: new AppError("CRM_INVOICE_NOT_FOUND") };
  return { ok: true, data: invoice.data };
}

/**
 * The PDF attachment is not built: the repo has no PDF generator and adding a
 * dependency was not part of this phase. The email carries the invoice fields
 * until that is decided.
 */
export async function sendInvoiceCopy(
  tenantId: string,
  invoiceId: string,
): Promise<Result<{ email: string; number: string }>> {
  const tenant = await readTenant(tenantId);
  if (!tenant.ok) return tenant;
  const email = requireEmail(tenant.data);

  const invoice = await readInvoice(tenantId, invoiceId);
  if (!invoice.ok) return invoice;

  await sendPlatformMessage({
    channel: "email",
    to: email,
    subject: `Invoice ${invoice.data.number} from pr-axis`,
    body: [
      `Invoice ${invoice.data.number}`,
      `Amount: ${formatAmount(invoice.data.amount, invoice.data.currency)}`,
      `Status: ${INVOICE_STATUS_LABEL[invoice.data.status]}`,
      `Due: ${invoice.data.due_date}`,
      invoice.data.paid_at ? `Paid: ${invoice.data.paid_at}` : "",
      "",
      tenant.data.business_name,
    ]
      .filter(Boolean)
      .join("\n"),
  });

  return { ok: true, data: { email, number: invoice.data.number } };
}

/**
 * The fee model and the tenant's Stripe customer are not in the data model yet,
 * so a portal link cannot be generated for any tenant. The action still checks
 * Stripe first, so the client gets the right message once billing exists.
 */
export async function sendBillingPortalLink(tenantId: string): Promise<Result<{ email: string }>> {
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: new AppError("CRM_CONFIG_MISSING") };

  const tenant = await readTenant(tenantId);
  if (!tenant.ok) return tenant;
  const email = requireEmail(tenant.data);

  const stripe = await query<{ id: string } | null>(
    () =>
      admin
        .from("tenant_credentials")
        .select("id")
        .eq("tenant_id", tenantId)
        .eq("provider", "stripe")
        .maybeSingle<{ id: string }>(),
    "CRM_INTEGRATION_NOT_CONNECTED",
  );
  if (!stripe.ok) return stripe;
  if (!stripe.data) return { ok: false, error: new AppError("CRM_INTEGRATION_NOT_CONNECTED") };

  return {
    ok: false,
    error: new AppError("CRM_VALIDATION_FAILED", {
      detail: {
        field: "stripeCustomerId",
        reason:
          "Billing is not set up for this client yet, so there is no portal to send. The platform fee model is still open.",
      },
    }),
  };
}

export async function markInvoicePaid(
  tenantId: string,
  invoiceId: string,
  method: PaymentMethod,
  note: string | null,
): Promise<Result<{ number: string }>> {
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: new AppError("CRM_CONFIG_MISSING") };

  const invoice = await readInvoice(tenantId, invoiceId);
  if (!invoice.ok) return invoice;
  if (invoice.data.status === "paid") {
    return { ok: false, error: new AppError("CRM_INVOICE_ALREADY_PAID") };
  }

  const updated = await query<{ number: string }>(
    () =>
      admin
        .from("invoices")
        .update({
          status: "paid",
          paid_at: new Date().toISOString(),
          payment_method: method,
          note,
        })
        .eq("tenant_id", tenantId)
        .eq("id", invoiceId)
        .select("number")
        .single<{ number: string }>(),
    "CRM_INVOICE_NOT_FOUND",
  );
  if (!updated.ok) return updated;
  return { ok: true, data: updated.data };
}
