"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { recordInvoicePaymentAction } from "@/app/(client)/invoices/actions";
import { canSeeMoney } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { PAYMENT_IMPORT } from "@/lib/payment-import";

const rowSchema = z.object({
  line: z.number().int().positive(),
  invoiceId: z.uuid(),
  amountCents: z.number().int().positive().max(1_000_000_000),
  paidOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  note: z.string().max(2000).nullable().optional(),
});

const rowsSchema = z.array(rowSchema).min(1).max(500);

export type ImportRowResult = { line: number; ok: boolean; error: string | null };
export type ImportPaymentsResult = { ok: true; results: ImportRowResult[] } | { ok: false; error: string };

/**
 * Writes one payment per chosen row through the action the invoice page already
 * uses, so the money rules and the refund rule stay in one place. A row that
 * fails is named; the rows that saved stay saved.
 */
export async function importPaymentsAction(input: unknown): Promise<ImportPaymentsResult> {
  const session = await getClientSession();
  if (!session.ok) return { ok: false, error: PAYMENT_IMPORT.failed };
  if (!canSeeMoney(session.data.role)) return { ok: false, error: PAYMENT_IMPORT.noMoney };

  const parsed = rowsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: PAYMENT_IMPORT.failed };

  const results: ImportRowResult[] = [];
  for (const row of parsed.data) {
    const amount = (row.amountCents / 100).toFixed(2);
    const saved = await recordInvoicePaymentAction(row.invoiceId, {
      amount,
      paidOn: row.paidOn,
      method: "bank_transfer",
      note: row.note ?? null,
    });
    results.push({ line: row.line, ok: saved.error === null, error: saved.error });
  }

  revalidatePath("/payment-import");
  revalidatePath("/payments");
  revalidatePath("/refunds");
  return { ok: true, results };
}
