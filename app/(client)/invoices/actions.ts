"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can, isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { todayIn } from "@/lib/db/quotes";
import {
  createInvoiceFromQuote,
  setCustomerInvoiceState,
} from "@/lib/db/customer-invoices";
import { AppError, userMessage } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import { INVOICE_REFUSED, INVOICE_SEND } from "@/lib/invoice-words";
import { platformFromAddress } from "@/lib/mail/test-message";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";
import { sendInvoiceToCustomer } from "./send";

type InvoiceActionResult = { error: string | null; id?: string; number?: string };

const NOT_SAVED = INVOICE_REFUSED.failed;
const stateSchema = z.enum(["sent", "paid", "void"]);

async function context() {
  const session = await getClientSession();
  if (!session.ok) throw session.error;
  const { tenant, role } = session.data;
  if (!isClientRole(role) || !can(role, "settings.write")) {
    throw new AppError("CRM_UNAUTHORIZED");
  }
  await requireFeatureEnabled(tenant.id, "core_crm", "quotes");
  const supabase = await getServerSupabase();
  if (!supabase) throw new AppError("CRM_CONFIG_MISSING");
  return { session: session.data, supabase };
}

function refusal(error: AppError): string | null {
  const detail = JSON.stringify(error.detail ?? "").toLowerCase();
  if (detail.includes("only an accepted quote")) return INVOICE_REFUSED.onlyAccepted;
  if (detail.includes("that quote is not in this business")) return INVOICE_REFUSED.quoteNotFound;
  if (detail.includes("that invoice is not in this business")) return INVOICE_REFUSED.notFound;
  if (detail.includes("paid or void invoice cannot change") || detail.includes("sent invoice cannot go back")) {
    return INVOICE_REFUSED.closed;
  }
  return null;
}

async function caught(cause: unknown, fallback: string, tenantId?: string): Promise<string> {
  if (!(cause instanceof AppError)) throw cause;
  await failAction(cause, { tenantId, module: "quotes" });
  const specific = refusal(cause);
  if (specific) return specific;
  return cause.code === "CRM_UNAUTHORIZED" || cause.code === "CRM_VALIDATION_FAILED"
    ? userMessage(cause.code, fallback)
    : fallback;
}

export async function makeInvoiceFromQuoteAction(quoteId: string): Promise<InvoiceActionResult> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(quoteId).success) {
      return { error: INVOICE_REFUSED.quoteNotFound };
    }
    const today = todayIn(session.tenant.timezone ?? "Asia/Manila");
    const result = await createInvoiceFromQuote(supabase, tenantId, quoteId, today);
    if (!result.ok) return { error: await caught(result.error, NOT_SAVED, tenantId) };

    revalidatePath("/invoices");
    revalidatePath(`/quotes/${quoteId}`);
    return { error: null, id: result.data.id, number: result.data.number };
  } catch (cause) {
    return { error: await caught(cause, NOT_SAVED, tenantId) };
  }
}

/** Send the invoice mail and mark a draft sent in the same press. */
export async function sendInvoiceAction(invoiceId: string): Promise<{ error: string | null }> {
  let tenantId: string | undefined;
  try {
    const { session } = await context();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(invoiceId).success) return { error: INVOICE_REFUSED.notFound };

    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");
    const from = platformFromAddress();
    if (!from) return { error: INVOICE_SEND.failed };

    const result = await sendInvoiceToCustomer(admin, {
      tenant: session.tenant,
      invoiceId,
      from,
    });
    if (result.status === "failed") return { error: result.message };

    revalidatePath("/invoices");
    revalidatePath(`/invoices/${invoiceId}`);
    return { error: null };
  } catch (cause) {
    return { error: await caught(cause, INVOICE_SEND.failed, tenantId) };
  }
}

export async function markInvoiceStateAction(
  invoiceId: string,
  state: "sent" | "paid" | "void",
): Promise<{ error: string | null }> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(invoiceId).success) return { error: INVOICE_REFUSED.notFound };
    const parsed = stateSchema.safeParse(state);
    if (!parsed.success) return { error: INVOICE_REFUSED.notFound };

    const result = await setCustomerInvoiceState(supabase, tenantId, invoiceId, parsed.data);
    if (!result.ok) return { error: await caught(result.error, NOT_SAVED, tenantId) };

    revalidatePath("/invoices");
    revalidatePath(`/invoices/${invoiceId}`);
    return { error: null };
  } catch (cause) {
    return { error: await caught(cause, NOT_SAVED, tenantId) };
  }
}
