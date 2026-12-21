"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { query } from "@/lib/db/result";
import { addInvoiceTime, listInvoiceTimeRows, readInvoiceBillTarget } from "@/lib/db/invoice-time";
import { AppError, userMessage } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import {
  buildInvoiceTimeLines,
  INVOICE_TIME_COPY,
  invoiceTimeRefusal,
  type LineMode,
  type TimeEntryForLine,
  type TimeRangeKey,
} from "@/lib/invoice-time";
import { getServerSupabase } from "@/lib/supabase/server";

const NOT_SAVED = INVOICE_TIME_COPY.refusals.notSaved;

const rowsInput = z.object({
  invoiceId: z.uuid(),
  range: z.enum(["this_week", "last_week", "this_month", "custom"]),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  includeUsed: z.boolean(),
});

export type InvoiceTimeRowsResult =
  | { ok: true; rows: Awaited<ReturnType<typeof listInvoiceTimeRows>> extends never ? never : Array<{
      id: string;
      spentOn: string;
      minutes: number;
      note: string | null;
      projectId: string | null;
      projectName: string | null;
      taskTitle: string | null;
      personLabel: string;
      onInvoice: boolean;
    }> }
  | { ok: false; error: string };

/** The dialog's list for one range. Read only. */
export async function readInvoiceTimeRowsAction(input: unknown): Promise<InvoiceTimeRowsResult> {
  try {
    const session = await getClientSession();
    if (!session.ok) throw session.error;
    const parsed = rowsInput.safeParse(input);
    if (!parsed.success) return { ok: false, error: INVOICE_TIME_COPY.refusals.noEntries };

    const supabase = await getServerSupabase();
    if (!supabase) throw new AppError("CRM_CONFIG_MISSING");

    const target = await readInvoiceBillTarget(supabase, session.data.tenant.id, parsed.data.invoiceId);
    if (!target.ok) throw target.error;
    if (!target.data) return { ok: false, error: INVOICE_TIME_COPY.refusals.foreign };

    const rows = await listInvoiceTimeRows(supabase, session.data.tenant.id, {
      invoiceId: parsed.data.invoiceId,
      companyId: target.data.companyId,
      contactId: target.data.contactId,
      from: parsed.data.from,
      to: parsed.data.to,
      includeUsed: parsed.data.includeUsed,
    });
    if (!rows.ok) throw rows.error;
    return { ok: true, rows: rows.data };
  } catch (cause) {
    if (!(cause instanceof AppError)) throw cause;
    await failAction(cause, { module: "quotes" });
    return { ok: false, error: userMessage(cause.code, NOT_SAVED) };
  }
}

const addInput = z.object({
  invoiceId: z.uuid(),
  mode: z.enum(["project", "entry"]),
  rateCents: z.number().int(),
  entryIds: z.array(z.uuid()).min(1).max(200),
});

export type InvoiceTimeAddResult =
  | { ok: true; totalCents: number; marked: number }
  | { ok: false; error: string };

/**
 * The one write. The app computes the lines, and the database function checks
 * the business, the draft state and that every entry is unused, then writes the
 * lines and marks the entries in one transaction.
 */
export async function addTrackedTimeAction(input: unknown): Promise<InvoiceTimeAddResult> {
  let tenantId: string | undefined;
  try {
    const session = await getClientSession();
    if (!session.ok) throw session.error;
    tenantId = session.data.tenant.id;
    const isOwner = can(session.data.role, "settings.write") && session.data.role === "client_admin";

    const parsed = addInput.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: await failAction(
        new AppError("CRM_VALIDATION_FAILED", { detail: { issues: parsed.error.issues } }),
        { tenantId, module: "quotes" },
      ) };
    }

    const supabase = await getServerSupabase();
    if (!supabase) throw new AppError("CRM_CONFIG_MISSING");

    const target = await readInvoiceBillTarget(supabase, tenantId, parsed.data.invoiceId);
    if (!target.ok) throw target.error;
    if (!target.data) return { ok: false, error: INVOICE_TIME_COPY.refusals.foreign };

    const refusal = invoiceTimeRefusal({
      state: target.data.state,
      isOwner,
      entryCount: parsed.data.entryIds.length,
      rateCents: parsed.data.rateCents,
    });
    if (refusal) return { ok: false, error: refusal };

    const entries = await query<Array<{
      id: string;
      minutes: number | string;
      spent_on: string;
      note: string | null;
      project_id: string | null;
      invoice_id: string | null;
      project: { name: string | null } | Array<{ name: string | null }> | null;
      task: { title: string | null } | Array<{ title: string | null }> | null;
    }>>(() =>
      supabase
        .from("time_entries")
        .select("id, minutes, spent_on, note, project_id, invoice_id, project:projects(name), task:tasks(title)")
        .eq("tenant_id", tenantId)
        .in("id", parsed.data.entryIds)
        .not("minutes", "is", null)
        .returns<Array<{
          id: string;
          minutes: number | string;
          spent_on: string;
          note: string | null;
          project_id: string | null;
          invoice_id: string | null;
          project: { name: string | null } | Array<{ name: string | null }> | null;
          task: { title: string | null } | Array<{ title: string | null }> | null;
        }>>(),
    );
    if (!entries.ok) throw entries.error;
    if (entries.data.length !== parsed.data.entryIds.length) {
      return { ok: false, error: INVOICE_TIME_COPY.refusals.foreign };
    }
    if (entries.data.some((entry) => entry.invoice_id)) {
      return { ok: false, error: INVOICE_TIME_COPY.refusals.used };
    }

    const forLines: TimeEntryForLine[] = entries.data.map((entry) => {
      const project = Array.isArray(entry.project) ? entry.project[0] ?? null : entry.project;
      const task = Array.isArray(entry.task) ? entry.task[0] ?? null : entry.task;
      return {
        id: entry.id,
        minutes: Math.round(Number(entry.minutes ?? 0)),
        spentOn: entry.spent_on,
        note: entry.note,
        projectId: entry.project_id,
        projectName: project?.name ?? null,
        taskTitle: task?.title ?? null,
      };
    });

    const lines = buildInvoiceTimeLines(forLines, {
      mode: parsed.data.mode as LineMode,
      rateCents: parsed.data.rateCents,
    });
    if (lines.length === 0) return { ok: false, error: INVOICE_TIME_COPY.refusals.noEntries };

    const added = await addInvoiceTime(supabase, parsed.data.invoiceId, parsed.data.entryIds, lines);
    if (!added.ok) {
      await failAction(added.error, { tenantId, module: "quotes" });
      return { ok: false, error: userMessage(added.error.code, NOT_SAVED) };
    }

    revalidatePath(`/invoices/${parsed.data.invoiceId}`);
    return { ok: true, totalCents: added.data.totalCents, marked: added.data.marked };
  } catch (cause) {
    if (!(cause instanceof AppError)) throw cause;
    await failAction(cause, { tenantId, module: "quotes" });
    return { ok: false, error: userMessage(cause.code, NOT_SAVED) };
  }
}

export type InvoiceTimeRange = { key: TimeRangeKey; from: string; to: string };
