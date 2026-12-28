"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can, canSeeMoney, isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { getCustomerInvoice, setCustomerInvoiceState } from "@/lib/db/customer-invoices";
import {
  getPaymentForRefund,
  markPaymentRefunded,
  refundsOff,
  undoPaymentRefund,
} from "@/lib/db/customer-payment-refunds";
import { todayIn } from "@/lib/db/quotes";
import { AppError, userMessage } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import { PAYMENT_REFUND } from "@/lib/payment-refund-words";
import { parsePaymentDate } from "@/lib/payment-list";
import { getServerSupabase } from "@/lib/supabase/server";

type RefundResult = { error: string | null };

async function context() {
  const session = await getClientSession();
  if (!session.ok) throw session.error;
  const { tenant, userId, role } = session.data;
  if (!isClientRole(role) || !can(role, "settings.write") || !canSeeMoney(role)) {
    throw new AppError("CRM_UNAUTHORIZED");
  }
  await requireFeatureEnabled(tenant.id, "core_crm", "quotes");
  const supabase = await getServerSupabase();
  if (!supabase) throw new AppError("CRM_CONFIG_MISSING");
  return { tenant, userId, supabase };
}

/** The plain line a person reads. The detail goes to the log, never the screen. */
async function refusal(cause: unknown, fallback: string, tenantId?: string): Promise<string> {
  if (!(cause instanceof AppError)) throw cause;
  await failAction(cause, { tenantId, module: "quotes" });
  return cause.code === "CRM_UNAUTHORIZED" ? userMessage(cause.code, fallback) : fallback;
}

/**
 * The invoice shows unpaid again once its payments no longer cover it, and
 * paid again once they do. The app never guesses: the invoice is read after
 * the write, and the change goes through the one state function.
 */
async function settleInvoice(
  supabase: Awaited<ReturnType<typeof getServerSupabase>>,
  tenantId: string,
  invoiceId: string,
  timeZone: string,
): Promise<void> {
  if (!supabase) return;
  const invoice = await getCustomerInvoice(supabase, tenantId, invoiceId, todayIn(timeZone));
  if (!invoice.ok || !invoice.data) return;
  const current = invoice.data.state;
  if (invoice.data.paidByPayments && current === "paid" && invoice.data.owedCents > 0) {
    await setCustomerInvoiceState(supabase, tenantId, invoiceId, "sent");
  }
}

export async function markPaymentRefundedAction(
  paymentId: string,
  input: { day: string; reason: string | null },
): Promise<RefundResult> {
  let tenantId: string | undefined;
  try {
    const { tenant, userId, supabase } = await context();
    tenantId = tenant.id;
    if (!z.uuid().safeParse(paymentId).success) return { error: PAYMENT_REFUND.notFound };
    const day = parsePaymentDate(input.day);
    if (!day) return { error: PAYMENT_REFUND.badDay };
    const reason = (input.reason ?? "").trim().slice(0, 500) || null;
    if (await refundsOff(supabase)) return { error: PAYMENT_REFUND.off };
    const payment = await getPaymentForRefund(supabase, tenant.id, paymentId);
    if (!payment.ok) return { error: await refusal(payment.error, PAYMENT_REFUND.markFailed, tenant.id) };
    if (!payment.data) return { error: PAYMENT_REFUND.notFound };
    const written = await markPaymentRefunded(supabase, tenant.id, paymentId, {
      day,
      reason,
      userId,
    });
    if (!written.ok) return { error: await refusal(written.error, PAYMENT_REFUND.markFailed, tenant.id) };
    await settleInvoice(supabase, tenant.id, payment.data.invoiceId, tenant.timezone ?? "Asia/Manila");
    revalidatePath("/payments");
    revalidatePath(`/payments/${paymentId}`);
    revalidatePath(`/invoices/${payment.data.invoiceId}`);
    return { error: null };
  } catch (cause) {
    return { error: await refusal(cause, PAYMENT_REFUND.markFailed, tenantId) };
  }
}

export async function undoPaymentRefundAction(paymentId: string): Promise<RefundResult> {
  let tenantId: string | undefined;
  try {
    const { tenant, supabase } = await context();
    tenantId = tenant.id;
    if (!z.uuid().safeParse(paymentId).success) return { error: PAYMENT_REFUND.notFound };
    if (await refundsOff(supabase)) return { error: PAYMENT_REFUND.off };
    const payment = await getPaymentForRefund(supabase, tenant.id, paymentId);
    if (!payment.ok) return { error: await refusal(payment.error, PAYMENT_REFUND.undoFailed, tenant.id) };
    if (!payment.data) return { error: PAYMENT_REFUND.notFound };
    const written = await undoPaymentRefund(supabase, tenant.id, paymentId);
    if (!written.ok) return { error: await refusal(written.error, PAYMENT_REFUND.undoFailed, tenant.id) };
    revalidatePath("/payments");
    revalidatePath(`/payments/${paymentId}`);
    revalidatePath(`/invoices/${payment.data.invoiceId}`);
    return { error: null };
  } catch (cause) {
    return { error: await refusal(cause, PAYMENT_REFUND.undoFailed, tenantId) };
  }
}
