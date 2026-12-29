"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can, isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import {
  createSignedTenantFileUrl,
  deleteTenantFileObject,
  putTenantFileObject,
  tenantFileExists,
} from "@/lib/file-storage";
import { recordActivity, userActor } from "@/lib/db/activity";
import {
  createExpense,
  deleteExpense,
  findExpense,
  markExpensePaid,
  saveExpenseReceipt,
  setExpenseRepeatPaused,
  setExpenseRepeatState,
  updateExpense,
} from "@/lib/db/expenses";
import { AppError } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import { dateInZone } from "@/lib/booking";
import {
  EXPENSE,
  EXPENSE_CATEGORIES,
  BILL_REPEAT,
  EXPENSE_REPEAT,
  EXPENSE_REPEAT_RULES,
  billRepeatAnchor,
  expenseRepeatNextDue,
  isExpenseCategory,
  isExpenseRepeatRule,
  receiptFileName,
  type ExpenseRepeatRule,
} from "@/lib/expenses";
import { INVOICE_FILE, validateInvoiceFile } from "@/lib/invoice-files";
import { UNPAID_BILL } from "@/lib/unpaid-bills";
import { parseInvoicePaymentAmount } from "@/lib/invoice-words";
import { getServerSupabase } from "@/lib/supabase/server";

const expenseSchema = z.object({
  spentOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  paidTo: z.string().trim().min(1).max(160),
  amount: z.string().trim().max(40),
  currency: z.string().trim().regex(/^[A-Za-z]{3}$/),
  category: z.enum(EXPENSE_CATEGORIES),
  projectId: z.string().uuid().nullable(),
  contactId: z.string().uuid().nullable(),
  note: z.string().trim().max(1000).nullable(),
  repeatRule: z.enum(EXPENSE_REPEAT_RULES.map((rule) => rule.value) as [ExpenseRepeatRule, ...ExpenseRepeatRule[]]),
  repeatDay: z.coerce.number().int().min(1).max(31).optional(),
});

export type ExpenseFormInput = {
  spentOn: string;
  paidTo: string;
  amount: string;
  currency: string;
  category: string;
  projectId: string | null;
  contactId: string | null;
  note: string;
  repeatRule: string;
  repeatDay?: number;
  receipt: File | null;
};

async function context() {
  const session = await getClientSession();
  if (!session.ok) throw session.error;
  const { tenant, role } = session.data;
  if (!isClientRole(role) || !can(role, "settings.write")) {
    throw new AppError("CRM_UNAUTHORIZED");
  }
  await requireFeatureEnabled(tenant.id, "expenses", "expenses");
  const supabase = await getServerSupabase();
  if (!supabase) throw new AppError("CRM_CONFIG_MISSING");
  return { session: session.data, supabase };
}

async function caught(cause: unknown, fallback: string, tenantId?: string): Promise<string> {
  if (!(cause instanceof AppError)) throw cause;
  await failAction(cause, { tenantId, module: "expenses" });
  return cause.code === "CRM_UNAUTHORIZED" || cause.code === "CRM_VALIDATION_FAILED"
    ? fallback
    : fallback;
}

type Parsed = {
  spentOn: string;
  paidTo: string;
  amountCents: number;
  currency: string;
  category: (typeof EXPENSE_CATEGORIES)[number];
  projectId: string | null;
  contactId: string | null;
  note: string | null;
  repeatRule: ExpenseRepeatRule;
  repeatAnchor: string | null;
};

function parse(input: ExpenseFormInput): { ok: true; data: Parsed } | { ok: false; error: string } {
  const parsed = expenseSchema.safeParse(input);
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    if (field === "spentOn") return { ok: false, error: EXPENSE.badDate };
    if (field === "paidTo") return { ok: false, error: EXPENSE.badPaidTo };
    if (field === "currency") return { ok: false, error: EXPENSE.badCurrency };
    if (field === "category") return { ok: false, error: EXPENSE.badCategory };
    if (field === "note") return { ok: false, error: EXPENSE.badNote };
    if (field === "repeatRule") return { ok: false, error: EXPENSE.failed };
    return { ok: false, error: EXPENSE.failed };
  }
  const amount = parseInvoicePaymentAmount(parsed.data.amount);
  if (!amount.ok) return { ok: false, error: EXPENSE.badAmount };
  if (amount.cents <= 0) return { ok: false, error: EXPENSE.badAmount };
  if (!isExpenseCategory(parsed.data.category)) return { ok: false, error: EXPENSE.badCategory };
  if (!isExpenseRepeatRule(parsed.data.repeatRule)) return { ok: false, error: EXPENSE.failed };
  if (parsed.data.repeatRule !== "none" && parsed.data.repeatDay === undefined) {
    return { ok: false, error: BILL_REPEAT.badDay };
  }
  return {
    ok: true,
    data: {
      spentOn: parsed.data.spentOn,
      paidTo: parsed.data.paidTo,
      amountCents: amount.cents,
      currency: parsed.data.currency.toUpperCase(),
      category: parsed.data.category,
      projectId: parsed.data.projectId,
      contactId: parsed.data.contactId,
      note: parsed.data.note?.trim() ? parsed.data.note.trim() : null,
      repeatRule: parsed.data.repeatRule,
      repeatAnchor:
        parsed.data.repeatRule === "none"
          ? null
          : billRepeatAnchor(
              parsed.data.spentOn,
              parsed.data.repeatDay ?? Number(parsed.data.spentOn.slice(8, 10)),
            ),
    },
  };
}

/** The receipt goes in the same object store as the other record files. */
async function uploadReceipt(
  tenantId: string,
  expenseId: string,
  file: File,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const checked = validateInvoiceFile({ name: file.name, size: file.size, type: file.type });
  if (!checked.ok) return { ok: false, error: checked.error };
  const stored = await putTenantFileObject({
    tenantId,
    scopeId: expenseId,
    fileId: randomUUID(),
    contentType: checked.mimeType,
    body: new Uint8Array(await file.arrayBuffer()),
  });
  if (!stored.ok) {
    return {
      ok: false,
      error: stored.reason === "not_configured" ? INVOICE_FILE.notConfigured : INVOICE_FILE.failed,
    };
  }
  const saved = await saveExpenseReceipt(
    (await getServerSupabase()) as NonNullable<Awaited<ReturnType<typeof getServerSupabase>>>,
    tenantId,
    expenseId,
    { key: stored.data.key, name: file.name.slice(0, 255) },
  );
  if (!saved.ok) return { ok: false, error: INVOICE_FILE.failed };
  return { ok: true };
}

export async function addExpenseAction(
  input: ExpenseFormInput,
): Promise<{ error: string | null; id?: string; receiptFailed?: boolean }> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    const parsed = parse(input);
    if (!parsed.ok) return { error: parsed.error };

    const made = await createExpense(supabase, tenantId, session.userId, {
      ...parsed.data,
      today: dateInZone(new Date(), session.tenant.timezone ?? "Asia/Manila"),
    });
    if (!made.ok) return { error: await caught(made.error, EXPENSE.failed, tenantId) };

    // The expense row is saved. If the receipt file fails, keep the amount, say
    // so plainly, and let the owner add the file again on the open expense.
    let receiptFailed = false;
    if (input.receipt) {
      const uploaded = await uploadReceipt(tenantId, made.data.id, input.receipt);
      if (!uploaded.ok) receiptFailed = true;
    }

    await recordActivity({
      tenantId,
      actor: userActor(session),
      action: "expense.added",
      targetType: "expense",
      targetLabel: parsed.data.paidTo,
      targetId: made.data.id,
    });

    revalidatePath("/expenses");
    return { error: null, id: made.data.id, receiptFailed };
  } catch (cause) {
    return { error: await caught(cause, EXPENSE.failed, tenantId) };
  }
}

export async function editExpenseAction(
  expenseId: string,
  input: ExpenseFormInput,
): Promise<{ error: string | null; receiptFailed?: boolean }> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(expenseId).success) return { error: EXPENSE.notFound };
    const parsed = parse(input);
    if (!parsed.ok) return { error: parsed.error };

    const existing = await findExpense(supabase, tenantId, expenseId);
    if (!existing.ok) return { error: await caught(existing.error, EXPENSE.failed, tenantId) };
    if (!existing.data) return { error: EXPENSE.notFound };

    // A copy belongs to the repeat job, so it never carries a rule of its own.
    const repeatRule: ExpenseRepeatRule = existing.data.repeatSourceId
      ? "none"
      : parsed.data.repeatRule;
    const sameRule = existing.data.repeatRule === repeatRule;
    // A rule that keeps the same schedule keeps its start day and its count, so
    // an edit never makes a second copy of a period it already made.
    const saved = await updateExpense(supabase, tenantId, expenseId, {
      ...parsed.data,
      repeatRule,
      repeatAnchor:
        repeatRule === "none"
          ? null
          : sameRule
            ? (existing.data.repeatAnchor ?? existing.data.spentOn)
            : (parsed.data.repeatAnchor ?? parsed.data.spentOn),
      repeatIndex: repeatRule === "none" || !sameRule ? 0 : existing.data.repeatIndex,
      repeatStoppedAt:
        repeatRule === "none" || !sameRule ? null : existing.data.repeatStoppedAt,
    });
    if (!saved.ok) return { error: await caught(saved.error, EXPENSE.failed, tenantId) };

    // The change is saved. A failed receipt keeps it and says so.
    let receiptFailed = false;
    if (input.receipt) {
      const uploaded = await uploadReceipt(tenantId, expenseId, input.receipt);
      if (!uploaded.ok) receiptFailed = true;
    }

    await recordActivity({
      tenantId,
      actor: userActor(session),
      action: "expense.updated",
      targetType: "expense",
      targetLabel: parsed.data.paidTo,
      targetId: expenseId,
    });

    revalidatePath("/expenses");
    return { error: null, receiptFailed };
  } catch (cause) {
    return { error: await caught(cause, EXPENSE.failed, tenantId) };
  }
}

/** One press stops a repeat or starts it again. A restart skips the missed days. */
export async function setExpenseRepeatStateAction(
  expenseId: string,
  stopped: boolean,
): Promise<{ error: string | null; nextDate?: string }> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(expenseId).success) return { error: EXPENSE.notFound };

    const existing = await findExpense(supabase, tenantId, expenseId);
    if (!existing.ok) return { error: await caught(existing.error, EXPENSE_REPEAT.stateFailed, tenantId) };
    if (!existing.data) return { error: EXPENSE.notFound };
    const expense = existing.data;
    if (expense.repeatSourceId || expense.repeatRule === "none") {
      return { error: EXPENSE_REPEAT.stateFailed };
    }

    const today = dateInZone(new Date(), session.tenant.timezone ?? "Asia/Manila");
    const anchor = expense.repeatAnchor ?? expense.spentOn;
    // A restart continues from the first day after today: the days it was stopped
    // make no copies, and the same day of the month still holds.
    const due = stopped ? null : expenseRepeatNextDue(anchor, expense.repeatRule, expense.repeatIndex, today);
    if (!stopped && !due) return { error: EXPENSE_REPEAT.stateFailed };

    const saved = await setExpenseRepeatState(supabase, tenantId, expenseId, {
      stopped,
      anchor,
      // The count is the number of periods already made, so the next one follows it.
      index: due ? due.index : expense.repeatIndex,
    });
    if (!saved.ok) return { error: await caught(saved.error, EXPENSE_REPEAT.stateFailed, tenantId) };

    await recordActivity({
      tenantId,
      actor: userActor(session),
      action: stopped ? "expense.repeat_stopped" : "expense.repeat_started",
      targetType: "expense",
      targetLabel: expense.paidTo,
      targetId: expenseId,
    });

    revalidatePath("/expenses");
    return { error: null, nextDate: due ? due.date : undefined };
  } catch (cause) {
    return { error: await caught(cause, EXPENSE_REPEAT.stateFailed, tenantId) };
  }
}

/** One press pauses a repeating bill or resumes it. A resume skips paused days. */
export async function setBillRepeatPausedAction(
  expenseId: string,
  paused: boolean,
  today: string,
): Promise<{ error: string | null; nextDate?: string }> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(expenseId).success) return { error: EXPENSE.notFound };
    if (!z.string().regex(/^\d{4}-\d{2}-\d{2}$/).safeParse(today).success) {
      return { error: BILL_REPEAT.stateFailed };
    }

    const existing = await findExpense(supabase, tenantId, expenseId);
    if (!existing.ok) return { error: await caught(existing.error, BILL_REPEAT.stateFailed, tenantId) };
    if (!existing.data) return { error: EXPENSE.notFound };
    const expense = existing.data;
    if (expense.repeatSourceId || expense.repeatRule === "none" || expense.repeatStoppedAt) {
      return { error: BILL_REPEAT.stateFailed };
    }

    const anchor = expense.repeatAnchor ?? expense.spentOn;
    const due = paused
      ? null
      : expenseRepeatNextDue(anchor, expense.repeatRule, expense.repeatIndex, today);
    if (!paused && !due) return { error: BILL_REPEAT.stateFailed };

    const saved = await setExpenseRepeatPaused(supabase, tenantId, expenseId, {
      paused,
      ...(due ? { anchor, index: due.index } : {}),
    });
    if (!saved.ok) return { error: await caught(saved.error, BILL_REPEAT.stateFailed, tenantId) };

    await recordActivity({
      tenantId,
      actor: userActor(session),
      action: paused ? "expense.repeat_paused" : "expense.repeat_resumed",
      targetType: "expense",
      targetLabel: expense.paidTo,
      targetId: expenseId,
    });

    revalidatePath("/expenses");
    return { error: null, nextDate: due ? due.date : undefined };
  } catch (cause) {
    return { error: await caught(cause, BILL_REPEAT.stateFailed, tenantId) };
  }
}

export async function deleteExpenseAction(
  expenseId: string,
): Promise<{ error: string | null }> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(expenseId).success) return { error: EXPENSE.notFound };

    const existing = await findExpense(supabase, tenantId, expenseId);
    if (!existing.ok) return { error: await caught(existing.error, EXPENSE.removeFailed, tenantId) };
    if (!existing.data) return { error: EXPENSE.notFound };

    const removed = await deleteExpense(supabase, tenantId, expenseId);
    if (!removed.ok) return { error: await caught(removed.error, EXPENSE.removeFailed, tenantId) };

    if (removed.data.receiptKey) {
      await deleteTenantFileObject(tenantId, removed.data.receiptKey).catch(() => undefined);
    }

    await recordActivity({
      tenantId,
      actor: userActor(session),
      action: "expense.deleted",
      targetType: "expense",
      targetLabel: existing.data.paidTo,
      targetId: expenseId,
    });

    revalidatePath("/expenses");
    return { error: null };
  } catch (cause) {
    return { error: await caught(cause, EXPENSE.removeFailed, tenantId) };
  }
}

/** A short-lived link to one receipt, for a person who may change money. */
export async function expenseReceiptLinkAction(
  expenseId: string,
): Promise<{ url: string; fileName: string } | { error: string }> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(expenseId).success) return { error: EXPENSE.notFound };

    const existing = await findExpense(supabase, tenantId, expenseId);
    if (!existing.ok) return { error: EXPENSE.receiptLinkFailed };
    if (!existing.data) return { error: EXPENSE.notFound };
    const receiptKey = existing.data.receiptKey;
    if (!receiptKey) return { error: EXPENSE.receiptGone };

    const found = await tenantFileExists(tenantId, receiptKey);
    if (!found.ok) return { error: EXPENSE.receiptLinkFailed };
    if (!found.data.exists) return { error: EXPENSE.receiptGone };

    const signed = await createSignedTenantFileUrl(tenantId, receiptKey);
    if (!signed.ok) return { error: EXPENSE.receiptLinkFailed };

    return {
      url: signed.data.url,
      fileName: receiptFileName(existing.data.spentOn, existing.data.category, existing.data.receiptName),
    };
  } catch (cause) {
    await caught(cause, EXPENSE.receiptLinkFailed, tenantId);
    return { error: EXPENSE.receiptLinkFailed };
  }
}

export type BillPaidResult = { ok: true } | { error: string };

/** Marks one future-dated bill paid by moving its day to today. */
export async function markBillPaidAction(expenseId: string): Promise<BillPaidResult> {
  try {
    const { session, supabase } = await context();
    const id = z.uuid().safeParse(expenseId);
    if (!id.success) return { error: UNPAID_BILL.failed };
    const today = dateInZone(new Date(), session.tenant.timezone ?? "Asia/Manila");
    const paid = await markExpensePaid(supabase, session.tenant.id, id.data, today);
    if (!paid.ok) {
      await failAction(paid.error, { tenantId: session.tenant.id, module: "expenses" });
      return { error: UNPAID_BILL.failed };
    }
    revalidatePath("/expenses");
    revalidatePath("/reports");
    revalidatePath("/coming-up");
    return { ok: true };
  } catch (cause) {
    if (!(cause instanceof AppError)) throw cause;
    await failAction(cause, { module: "expenses" });
    return { error: UNPAID_BILL.failed };
  }
}
