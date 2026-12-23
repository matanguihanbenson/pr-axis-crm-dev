"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { recordActivity, userActor } from "@/lib/db/activity";
import { getClientSession } from "@/lib/auth/session";
import { readInvoiceDraft, updateInvoiceDraft } from "@/lib/db/invoice-edit";
import { AppError, userMessage } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import { invoiceDraftCheck, INVOICE_EDIT, invoiceEditRefusal } from "@/lib/invoice-edit";
import { getServerSupabase } from "@/lib/supabase/server";

const NOT_SAVED = INVOICE_EDIT.refusals.notSaved;

const lineSchema = z.object({
  description: z.string().trim().min(1).max(200),
  quantity: z.number().positive().max(1_000_000),
  unitPriceCents: z.number().int().min(0).max(100_000_000),
});

const inputSchema = z.object({
  note: z.string().max(2000).nullable(),
  issueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  lines: z.array(lineSchema).min(1).max(200),
});

export type InvoiceEditResult = { error: string | null; totalCents?: number };

/**
 * The one save of the draft editor. The business comes from the session, the
 * invoice must be a draft of this business, the loaded updated time must still
 * match, and the database writes the lines, the total and the released hours in
 * one transaction. A client cannot post the total; it is computed here and in
 * the database from the lines.
 */
export async function updateInvoiceDraftAction(
  invoiceId: unknown,
  input: unknown,
  expectedUpdatedAt: unknown,
): Promise<InvoiceEditResult> {
  let tenantId: string | undefined;
  try {
    const session = await getClientSession();
    if (!session.ok) throw session.error;
    tenantId = session.data.tenant.id;

    if (!z.uuid().safeParse(invoiceId).success) return { error: INVOICE_EDIT.refusals.notDraft };
    const parsed = inputSchema.safeParse(input);
    if (!parsed.success) {
      return {
        error: await failAction(
          new AppError("CRM_VALIDATION_FAILED", { detail: { issues: parsed.error.issues } }),
          { tenantId, module: "quotes" },
        ),
      };
    }
    const updatedAt = z.string().safeParse(expectedUpdatedAt);
    if (!updatedAt.success) return { error: INVOICE_EDIT.refusals.stale };

    const supabase = await getServerSupabase();
    if (!supabase) throw new AppError("CRM_CONFIG_MISSING");

    const draft = await readInvoiceDraft(supabase, tenantId, String(invoiceId));
    if (!draft.ok) throw draft.error;
    if (!draft.data) return { error: INVOICE_EDIT.refusals.notDraft };

    const refusal = invoiceEditRefusal({
      state: draft.data.state,
      isOwner: session.data.role === "client_admin",
    });
    if (refusal) return { error: refusal };

    const check = invoiceDraftCheck({
      note: parsed.data.note,
      issueDate: parsed.data.issueDate,
      dueDate: parsed.data.dueDate,
      lines: parsed.data.lines,
    });
    if (check) return { error: check };

    if (draft.data.updatedAt !== updatedAt.data) {
      return { error: INVOICE_EDIT.refusals.stale };
    }

    const saved = await updateInvoiceDraft(supabase, draft.data.id, {
      expectedUpdatedAt: updatedAt.data,
      note: parsed.data.note,
      issueDate: parsed.data.issueDate,
      dueDate: parsed.data.dueDate,
      lines: parsed.data.lines,
    });
    if (!saved.ok) {
      await failAction(saved.error, { tenantId, module: "quotes" });
      const stale = JSON.stringify(saved.error.detail ?? {}).includes("This invoice changed");
      return { error: stale ? INVOICE_EDIT.refusals.stale : userMessage(saved.error.code, NOT_SAVED) };
    }

    await recordActivity({
      tenantId,
      actor: userActor(session.data),
      action: "invoice.updated",
      targetType: "invoice",
      targetLabel: draft.data.number,
      targetId: draft.data.id,
    });

    revalidatePath(`/invoices/${draft.data.id}`);
    revalidatePath("/invoices");
    return { error: null, totalCents: saved.data.totalCents };
  } catch (cause) {
    if (!(cause instanceof AppError)) throw cause;
    await failAction(cause, { tenantId, module: "quotes" });
    return { error: userMessage(cause.code, NOT_SAVED) };
  }
}
