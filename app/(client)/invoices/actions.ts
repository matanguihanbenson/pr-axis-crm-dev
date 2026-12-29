"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can, isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { readInvoiceNumber, recordActivity, userActor } from "@/lib/db/activity";
import { todayIn } from "@/lib/db/quotes";
import {
  addCustomerInvoiceFiles,
  removeCustomerInvoiceFile,
} from "@/lib/db/customer-invoice-files";
import {
  copyCustomerInvoice,
  createInvoiceFromQuote,
  getCustomerInvoice,
  getInvoiceForQuote,
  recordCustomerInvoicePayment,
  removeCustomerInvoicePayment,
  setCustomerInvoiceState,
} from "@/lib/db/customer-invoices";
import {
  createCustomerInvoiceRepeat,
  setCustomerInvoiceRepeatState,
} from "@/lib/db/customer-invoice-repeats";
import { setCustomerInvoiceReminderMode } from "@/lib/db/customer-invoice-reminders";
import { INVOICE_FILE } from "@/lib/invoice-files";
import { MAIL_FAILURE_WORDS } from "@/lib/mail-failure-words";
import { sendCustomerInvoiceReminder } from "@/lib/invoice-reminder-send";
import {
  INVOICE_REMINDER,
  isInvoiceReminderMode,
  type InvoiceReminderMode,
} from "@/lib/invoice-reminders";
import {
  INVOICE_REPEAT,
  isInvoiceRepeatFrequency,
  isInvoiceRepeatMode,
  isValidIsoDay,
  type InvoiceRepeatState,
} from "@/lib/invoice-repeats";
import { AppError, userMessage } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import {
  INVOICE_MAKE,
  INVOICE_PAYMENT,
  INVOICE_REFUSED,
  INVOICE_SEND,
  normalizeInvoicePaymentMethod,
  parseInvoicePaymentAmount,
  type CustomerInvoiceState,
} from "@/lib/invoice-words";
import { INVOICE_COPY, invoiceCopyDates } from "@/lib/invoice-copy";
import { INVOICE_RECEIPT } from "@/lib/invoice-receipt";
import { sendCustomerInvoiceReceipt } from "@/lib/invoice-receipt-send";
import { platformFromAddress } from "@/lib/mail/test-message";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";
import { sendInvoiceToCustomer } from "./send";
import {
  INVOICE_SCHEDULE,
  parseScheduleTime,
  scheduleDayOk,
  scheduledSendIso,
} from "@/lib/invoice-schedule";
import { clearScheduledSend, writeScheduledSend } from "@/lib/db/invoice-schedule";

type InvoiceActionResult = {
  error: string | null;
  id?: string;
  number?: string;
  existing?: boolean;
};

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
  const databaseCode =
    typeof error.detail.databaseCode === "string" ? error.detail.databaseCode : "";
  if (detail.includes("already has an invoice")) return INVOICE_REFUSED.alreadyInvoiced;
  if (detail.includes("a declined quote")) return INVOICE_REFUSED.declined;
  if (detail.includes("only an accepted or sent quote")) return INVOICE_REFUSED.notAccepted;
  if (detail.includes("only an accepted quote")) return INVOICE_REFUSED.onlyAccepted;
  if (detail.includes("that quote is not in this business")) return INVOICE_REFUSED.quoteNotFound;
  if (detail.includes("that invoice is not in this business")) return INVOICE_PAYMENT.notFound;
  if (detail.includes("payment amount must be above zero")) return INVOICE_PAYMENT.zero;
  if (detail.includes("payment is above what is still owed")) return INVOICE_PAYMENT.aboveGeneric;
  if (detail.includes("paid invoice takes no more payments")) return INVOICE_PAYMENT.paid;
  if (detail.includes("void invoice takes no payments")) return INVOICE_PAYMENT.void;
  if (detail.includes("payment method is not valid")) return INVOICE_PAYMENT.badMethod;
  if (detail.includes("payment day is required")) return INVOICE_PAYMENT.badDay;
  if (detail.includes("payment note is too long")) return INVOICE_PAYMENT.badNote;
  if (detail.includes("that payment is not in this business")) return INVOICE_PAYMENT.paymentNotFound;
  if (detail.includes("void invoice takes no payment changes")) return INVOICE_PAYMENT.closed;
  if (detail.includes("paid or void invoice cannot change") || detail.includes("sent invoice cannot go back")) {
    return INVOICE_REFUSED.closed;
  }
  if (detail.includes("only a draft or sent invoice can repeat")) return INVOICE_REPEAT.notRepeatable;
  if (detail.includes("that repeat is not in this business")) return INVOICE_REPEAT.notFound;
  if (detail.includes("a stopped repeat cannot start again")) return INVOICE_REPEAT.stoppedClosed;
  if (
    detail.includes("crm_business_read_only") ||
    detail.includes("read-only until a slot is added")
  ) {
    return INVOICE_REFUSED.readOnly;
  }
  if (detail.includes("customer_invoices_tenant_number_idx")) {
    return INVOICE_REFUSED.numbering;
  }
  if (
    detail.includes("the issue day and due day are required") ||
    detail.includes("the due day cannot be before the issue day")
  ) {
    return INVOICE_REFUSED.badDates;
  }
  if (detail.includes("invoice-not-readable")) return INVOICE_REFUSED.notReadable;
  if (
    error.code === "CRM_CONFIG_MISSING" ||
    detail.includes("no-invoice-id") ||
    ["42703", "42883", "42P01", "PGRST202", "PGRST205"].includes(databaseCode) ||
    detail.includes("permission denied") ||
    detail.includes("does not exist") ||
    detail.includes("has no field") ||
    detail.includes("could not find the function") ||
    detail.includes("could not find the table")
  ) {
    return INVOICE_REFUSED.setup;
  }
  return null;
}

function validDay(value: string): boolean {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const paymentSchema = z.object({
  amount: z.string().max(80),
  paidOn: z.string().max(10),
  method: z.string().max(40),
  note: z.string().max(2000).optional().nullable(),
});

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
    const existing = await getInvoiceForQuote(supabase, tenantId, quoteId);
    if (!existing.ok) return { error: await caught(existing.error, INVOICE_MAKE.failed, tenantId) };
    if (existing.data) {
      return {
        error: INVOICE_REFUSED.alreadyInvoiced,
        id: existing.data.id,
        number: existing.data.number,
        existing: true,
      };
    }

    const result = await createInvoiceFromQuote(supabase, tenantId, quoteId, today);
    if (!result.ok) {
      // Another press made the invoice while this one waited. Return the one
      // invoice that now exists instead of making a second one.
      if (refusal(result.error) === INVOICE_REFUSED.alreadyInvoiced) {
        const raced = await getInvoiceForQuote(supabase, tenantId, quoteId);
        if (raced.ok && raced.data) {
          return {
            error: INVOICE_REFUSED.alreadyInvoiced,
            id: raced.data.id,
            number: raced.data.number,
            existing: true,
          };
        }
      }
      return { error: await caught(result.error, INVOICE_MAKE.failed, tenantId) };
    }

    await recordActivity({
      tenantId,
      actor: userActor(session),
      action: "invoice.created",
      targetType: "invoice",
      targetLabel: result.data.number || "Unknown invoice",
      targetId: result.data.id,
    });

    revalidatePath("/invoices");
    revalidatePath(`/quotes/${quoteId}`);
    return { error: null, id: result.data.id, number: result.data.number };
  } catch (cause) {
    return { error: await caught(cause, INVOICE_MAKE.failed, tenantId) };
  }
}

/** Send the invoice mail and mark a draft sent in the same press. */
export async function sendInvoiceAction(invoiceId: string): Promise<{ error: string | null }> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(invoiceId).success) return { error: INVOICE_REFUSED.notFound };
    const invoiceNumber = await readInvoiceNumber(supabase, tenantId, invoiceId);

    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");
    const from = platformFromAddress();
    if (!from) return { error: MAIL_FAILURE_WORDS.sender };

    const result = await sendInvoiceToCustomer(admin, {
      tenant: session.tenant,
      invoiceId,
      from,
    });
    if (result.status === "failed") return { error: result.message };

    await recordActivity({
      tenantId,
      actor: userActor(session),
      action: "invoice.sent",
      targetType: "invoice",
      targetLabel: invoiceNumber ?? "Unknown invoice",
      targetId: invoiceId,
    });

    revalidatePath("/invoices");
    revalidatePath(`/invoices/${invoiceId}`);
    return { error: null };
  } catch (cause) {
    return { error: await caught(cause, INVOICE_SEND.failed, tenantId) };
  }
}

/** Send later: keeps the draft and stores the instant the scheduler reads. */
export async function scheduleInvoiceSendAction(
  invoiceId: string,
  day: string,
  time: string,
): Promise<{ error: string | null }> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(invoiceId).success) return { error: INVOICE_REFUSED.notFound };
    const timeZone = session.tenant.timezone ?? "Asia/Manila";
    const today = todayIn(timeZone);
    if (!scheduleDayOk(day, today)) return { error: INVOICE_SCHEDULE.invalidDay };
    const clock = parseScheduleTime(time);
    if (!clock) return { error: INVOICE_SCHEDULE.invalidTime };
    const atIso = scheduledSendIso(day, clock, timeZone);

    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");
    const saved = await writeScheduledSend(admin, tenantId, invoiceId, atIso);
    if (!saved.ok) throw saved.error;
    if (!saved.data) return { error: INVOICE_SEND.notDraft };

    const invoiceNumber = await readInvoiceNumber(supabase, tenantId, invoiceId);
    await recordActivity({
      tenantId,
      actor: userActor(session),
      action: "invoice.send_scheduled",
      targetType: "invoice",
      targetLabel: invoiceNumber ?? "Unknown invoice",
      targetId: invoiceId,
    });

    revalidatePath("/invoices");
    revalidatePath(`/invoices/${invoiceId}`);
    return { error: null };
  } catch (cause) {
    return { error: await caught(cause, INVOICE_SCHEDULE.failed, tenantId) };
  }
}

/** Cancel a scheduled send before it goes. The invoice stays a draft. */
export async function cancelScheduledInvoiceSendAction(
  invoiceId: string,
): Promise<{ error: string | null }> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(invoiceId).success) return { error: INVOICE_REFUSED.notFound };

    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");
    const cleared = await clearScheduledSend(admin, tenantId, invoiceId);
    if (!cleared.ok) throw cleared.error;
    if (!cleared.data) return { error: INVOICE_REFUSED.notFound };

    const invoiceNumber = await readInvoiceNumber(supabase, tenantId, invoiceId);
    await recordActivity({
      tenantId,
      actor: userActor(session),
      action: "invoice.send_cancelled",
      targetType: "invoice",
      targetLabel: invoiceNumber ?? "Unknown invoice",
      targetId: invoiceId,
    });

    revalidatePath("/invoices");
    revalidatePath(`/invoices/${invoiceId}`);
    return { error: null };
  } catch (cause) {
    return { error: await caught(cause, INVOICE_SCHEDULE.failed, tenantId) };
  }
}

export async function sendInvoiceReminderAction(
  invoiceId: string,
): Promise<{
  error: string | null;
  sent?: boolean;
  reminder?: {
    id: string;
    stage: "manual" | "auto_3_days";
    reminderDay: string;
    toEmail: string;
    sentAt: string;
    createdBy: string | null;
  };
}> {
  let tenantId: string | undefined;
  try {
    const { session } = await context();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(invoiceId).success) return { error: INVOICE_REMINDER.notFound };

    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");
    const from = platformFromAddress();
    if (!from) return { error: INVOICE_REMINDER.failed };
    const today = todayIn(session.tenant.timezone ?? "Asia/Manila");

    const result = await sendCustomerInvoiceReminder(admin, {
      tenantId,
      invoiceId,
      day: today,
      from,
      actorId: session.userId,
    });
    if (!result.ok) return { error: result.error, sent: false };

    await recordActivity({
      tenantId,
      actor: userActor(session),
      action: "invoice.reminded",
      targetType: "invoice",
      targetLabel: result.invoiceNumber || "Unknown invoice",
      targetId: invoiceId,
    });

    revalidatePath("/invoices");
    revalidatePath(`/invoices/${invoiceId}`);
    if (result.contactId) revalidatePath(`/contacts/${result.contactId}`);
    return { error: null, sent: true, reminder: result.reminder };
  } catch (cause) {
    return { error: await caught(cause, INVOICE_REMINDER.failed, tenantId), sent: false };
  }
}

/** Send the one receipt for a paid invoice. The invoice itself does not change. */
export async function sendInvoiceReceiptAction(
  invoiceId: string,
): Promise<{ error: string | null; sent?: boolean; toEmail?: string }> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(invoiceId).success) {
      return { error: INVOICE_RECEIPT.notFound, sent: false };
    }

    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");
    const from = platformFromAddress();
    if (!from) return { error: INVOICE_RECEIPT.failed, sent: false };

    const result = await sendCustomerInvoiceReceipt(admin, {
      tenantId,
      invoiceId,
      timeZone: session.tenant.timezone ?? "Asia/Manila",
      from,
    });
    if (!result.ok) return { error: result.error, sent: false };

    const invoiceNumber = await readInvoiceNumber(supabase, tenantId, invoiceId);
    await recordActivity({
      tenantId,
      actor: userActor(session),
      action: "invoice.receipt_sent",
      targetType: "invoice",
      targetLabel: invoiceNumber || result.number || "Unknown invoice",
      targetId: invoiceId,
    });

    revalidatePath("/invoices");
    revalidatePath(`/invoices/${invoiceId}`);
    return { error: null, sent: true, toEmail: result.toEmail };
  } catch (cause) {
    return { error: await caught(cause, INVOICE_RECEIPT.failed, tenantId), sent: false };
  }
}

export async function setInvoiceReminderModeAction(
  mode: InvoiceReminderMode,
): Promise<{ error: string | null }> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    if (!isInvoiceReminderMode(mode)) return { error: INVOICE_REMINDER.settingFailed };

    const result = await setCustomerInvoiceReminderMode(supabase, tenantId, mode);
    if (!result.ok) return { error: await caught(result.error, INVOICE_REMINDER.settingFailed, tenantId) };

    revalidatePath("/invoices");
    revalidatePath("/invoices/[id]", "page");
    return { error: null };
  } catch (cause) {
    return { error: await caught(cause, INVOICE_REMINDER.settingFailed, tenantId) };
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
    const invoiceNumber = await readInvoiceNumber(supabase, tenantId, invoiceId);

    const result = await setCustomerInvoiceState(supabase, tenantId, invoiceId, parsed.data);
    if (!result.ok) return { error: await caught(result.error, NOT_SAVED, tenantId) };

    const action =
      parsed.data === "sent"
        ? "invoice.sent"
        : parsed.data === "paid"
          ? "invoice.paid"
          : "invoice.voided";
    await recordActivity({
      tenantId,
      actor: userActor(session),
      action,
      targetType: "invoice",
      targetLabel: invoiceNumber ?? "Unknown invoice",
      targetId: invoiceId,
    });

    revalidatePath("/invoices");
    revalidatePath(`/invoices/${invoiceId}`);
    return { error: null };
  } catch (cause) {
    return { error: await caught(cause, NOT_SAVED, tenantId) };
  }
}

export async function recordInvoicePaymentAction(
  invoiceId: string,
  input: { amount: string; paidOn: string; method: string; note?: string | null },
): Promise<{ error: string | null }> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(invoiceId).success) return { error: INVOICE_PAYMENT.notFound };

    const parsed = paymentSchema.safeParse(input);
    if (!parsed.success) {
      const field = parsed.error.issues[0]?.path[0];
      if (field === "amount") return { error: INVOICE_PAYMENT.badNumber };
      if (field === "paidOn") return { error: INVOICE_PAYMENT.badDay };
      if (field === "method") return { error: INVOICE_PAYMENT.badMethod };
      if (field === "note") return { error: INVOICE_PAYMENT.badNote };
      return { error: INVOICE_PAYMENT.failed };
    }
    if (!validDay(parsed.data.paidOn)) return { error: INVOICE_PAYMENT.badDay };

    const amount = parseInvoicePaymentAmount(parsed.data.amount);
    if (!amount.ok) return { error: amount.error };
    const method = normalizeInvoicePaymentMethod(parsed.data.method);
    if (!method) return { error: INVOICE_PAYMENT.badMethod };
    const note = parsed.data.note?.trim() ? parsed.data.note.trim() : null;

    const invoiceNumber = await readInvoiceNumber(supabase, tenantId, invoiceId);
    const result = await recordCustomerInvoicePayment(supabase, tenantId, invoiceId, {
      amountCents: amount.cents,
      paidOn: parsed.data.paidOn,
      method,
      note,
    });
    if (!result.ok) {
      return { error: await caught(result.error, INVOICE_PAYMENT.failed, tenantId) };
    }

    await recordActivity({
      tenantId,
      actor: userActor(session),
      action: "payment.recorded",
      targetType: "invoice",
      targetLabel: invoiceNumber ?? "Unknown invoice",
      targetId: invoiceId,
    });

    revalidatePath("/invoices");
    revalidatePath(`/invoices/${invoiceId}`);
    return { error: null };
  } catch (cause) {
    return { error: await caught(cause, INVOICE_PAYMENT.failed, tenantId) };
  }
}

export async function addInvoiceFilesAction(
  invoiceId: string,
  formData: FormData,
): Promise<{ error: string | null }> {
  let tenantId: string | undefined;
  try {
    const { session } = await context();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(invoiceId).success) return { error: INVOICE_FILE.notInvoice };

    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");
    const files = formData.getAll("files").filter((entry): entry is File => entry instanceof File);
    const result = await addCustomerInvoiceFiles(
      admin,
      tenantId,
      invoiceId,
      session.userId,
      files,
    );
    if (!result.ok) {
      if (result.cause) await failAction(result.cause, { tenantId, module: "quotes" });
      return { error: result.error };
    }

    revalidatePath("/invoices");
    revalidatePath(`/invoices/${invoiceId}`);
    return { error: null };
  } catch (cause) {
    return { error: await caught(cause, INVOICE_FILE.failed, tenantId) };
  }
}

export async function removeInvoiceFileAction(
  fileId: string,
): Promise<{ error: string | null; invoiceId?: string }> {
  let tenantId: string | undefined;
  try {
    const { session } = await context();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(fileId).success) return { error: INVOICE_FILE.fileNotFound };

    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");
    const result = await removeCustomerInvoiceFile(admin, tenantId, fileId);
    if (!result.ok) {
      if (result.cause) await failAction(result.cause, { tenantId, module: "quotes" });
      return { error: result.error };
    }

    revalidatePath("/invoices");
    revalidatePath(`/invoices/${result.data.invoiceId}`);
    return { error: null, invoiceId: result.data.invoiceId };
  } catch (cause) {
    return { error: await caught(cause, INVOICE_FILE.removeFailed, tenantId) };
  }
}

export async function createInvoiceRepeatAction(
  invoiceId: string,
  input: {
    frequency: string;
    firstDate: string;
    endsAfter?: number | null;
    intervalWeeks?: number;
    mode?: string;
  },
): Promise<{ error: string | null }> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(invoiceId).success) return { error: INVOICE_REFUSED.notFound };
    if (!isInvoiceRepeatFrequency(input.frequency)) return { error: INVOICE_REPEAT.failed };
    const mode = input.mode ?? "draft";
    if (!isInvoiceRepeatMode(mode)) return { error: INVOICE_REPEAT.failed };
    if (!isValidIsoDay(input.firstDate)) return { error: INVOICE_REPEAT.badDay };
    const today = todayIn(session.tenant.timezone ?? "Asia/Manila");
    if (input.firstDate < today) return { error: INVOICE_REPEAT.pastDay };
    const endsAfter = input.endsAfter ?? null;
    if (endsAfter !== null && (!Number.isInteger(endsAfter) || endsAfter < 1 || endsAfter > 999)) {
      return { error: INVOICE_REPEAT.badEnds };
    }
    const intervalWeeks = input.intervalWeeks ?? 1;
    if (!Number.isInteger(intervalWeeks) || intervalWeeks < 1 || intervalWeeks > 52) {
      return { error: INVOICE_REPEAT.badWeeks };
    }

    const result = await createCustomerInvoiceRepeat(supabase, tenantId, invoiceId, {
      frequency: input.frequency,
      firstDate: input.firstDate,
      endsAfter,
      intervalWeeks,
      mode,
    });
    if (!result.ok) return { error: await caught(result.error, INVOICE_REPEAT.failed, tenantId) };

    revalidatePath("/invoices");
    revalidatePath(`/invoices/${invoiceId}`);
    revalidatePath("/contacts");
    revalidatePath("/companies");
    return { error: null };
  } catch (cause) {
    return { error: await caught(cause, INVOICE_REPEAT.failed, tenantId) };
  }
}

export async function setInvoiceRepeatStateAction(
  repeatId: string,
  state: InvoiceRepeatState,
): Promise<{ error: string | null }> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(repeatId).success) return { error: INVOICE_REPEAT.notFound };
    const today = todayIn(session.tenant.timezone ?? "Asia/Manila");
    const result = await setCustomerInvoiceRepeatState(
      supabase,
      tenantId,
      repeatId,
      state,
      today,
    );
    if (!result.ok) return { error: await caught(result.error, INVOICE_REPEAT.stateFailed, tenantId) };

    const repeat = result.data;
    revalidatePath("/invoices");
    if (repeat?.invoiceId) revalidatePath(`/invoices/${repeat.invoiceId}`);
    if (repeat?.contactId) revalidatePath(`/contacts/${repeat.contactId}`);
    if (repeat?.companyId) revalidatePath(`/companies/${repeat.companyId}`);
    return { error: null };
  } catch (cause) {
    return { error: await caught(cause, INVOICE_REPEAT.stateFailed, tenantId) };
  }
}

export async function removeInvoicePaymentAction(
  paymentId: string,
  invoiceId?: string,
): Promise<{ error: string | null; state?: CustomerInvoiceState }> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(paymentId).success) {
      return { error: INVOICE_PAYMENT.paymentNotFound };
    }

    const result = await removeCustomerInvoicePayment(supabase, tenantId, paymentId);
    if (!result.ok) {
      return { error: await caught(result.error, INVOICE_PAYMENT.removeFailed, tenantId) };
    }

    revalidatePath("/invoices");
    if (invoiceId && z.uuid().safeParse(invoiceId).success) {
      revalidatePath(`/invoices/${invoiceId}`);
    }
    return { error: null, state: result.data };
  } catch (cause) {
    return { error: await caught(cause, INVOICE_PAYMENT.removeFailed, tenantId) };
  }
}

/**
 * A copy of an invoice, made as a fresh draft. The source stays exactly as it
 * was; the new draft is opened so it can be changed before it is sent.
 */
export async function copyInvoiceAction(invoiceId: string): Promise<InvoiceActionResult> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(invoiceId).success) return { error: INVOICE_REFUSED.notFound };

    const source = await getCustomerInvoice(
      supabase,
      tenantId,
      invoiceId,
      todayIn(session.tenant.timezone ?? "Asia/Manila"),
    );
    if (!source.ok) return { error: await caught(source.error, INVOICE_COPY.failed, tenantId) };
    if (!source.data) return { error: INVOICE_REFUSED.notFound };

    const today = todayIn(session.tenant.timezone ?? "Asia/Manila");
    const dates = invoiceCopyDates(today, source.data.issueDate, source.data.dueDate);
    const made = await copyCustomerInvoice(supabase, tenantId, invoiceId, dates);
    if (!made.ok) return { error: await caught(made.error, INVOICE_COPY.failed, tenantId) };

    await recordActivity({
      tenantId,
      actor: userActor(session),
      action: "invoice.copied",
      targetType: "invoice",
      targetLabel: source.data.number,
      targetId: made.data.id,
    });

    revalidatePath("/invoices");
    revalidatePath(`/invoices/${made.data.id}`);
    revalidatePath(`/invoices/${invoiceId}`);
    return { error: null, id: made.data.id, number: made.data.number };
  } catch (cause) {
    return { error: await caught(cause, INVOICE_COPY.failed, tenantId) };
  }
}
