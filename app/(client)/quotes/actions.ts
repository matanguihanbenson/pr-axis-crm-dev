"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can, isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { recordActivity, userActor } from "@/lib/db/activity";
import { listContactChoices } from "@/lib/db/contacts";
import {
  QUOTE_ANSWERED,
  QUOTE_CHASE,
  QUOTE_CUSTOMER,
  QUOTE_REFUSED,
  QUOTE_SEND,
  dateWords,
  type QuoteStatus,
} from "@/lib/quotes-words";
import { copyQuote, createQuote, getQuote, markQuote, todayIn, updateQuote } from "@/lib/db/quotes";
import { AppError, userMessage } from "@/lib/errors";
import { MAIL_FAILURE_WORDS } from "@/lib/mail-failure-words";
import { failAction } from "@/lib/errors/log";
import { platformFromAddress } from "@/lib/mail/test-message";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";
import {
  createInvoiceFromQuote,
  getInvoiceForQuote,
} from "@/lib/db/customer-invoices";
import { readInvoiceDraft, updateInvoiceDraft } from "@/lib/db/invoice-edit";
import { INVOICE_REFUSED, invoiceMoneyWords } from "@/lib/invoice-words";
import {
  INVOICE_DEPOSIT,
  depositCents,
  depositLineWords,
  type DepositPercent,
} from "@/lib/invoice-deposit";
import { addQuoteTemplate, removeQuoteTemplate } from "@/lib/db/quote-templates";
import { QUOTE_TEMPLATE_COPY } from "@/lib/quote-templates";
import { chaseQuoteToCustomer } from "./chase";
import { sendQuoteToCustomer } from "./send";

const NOT_SAVED =
  "The quote was not saved. Reload the page and try again. If it keeps happening, contact pr-axis.";

const lineSchema = z.object({
  description: z.string().trim().min(1).max(200),
  quantity: z.number().min(1).max(100000),
  unitPriceCents: z.number().int().min(0).max(100000000),
});

const quoteSchema = z.object({
  title: z.string().trim().min(1).max(200),
  contactId: z.uuid().nullable(),
  serviceId: z.uuid().nullable(),
  validUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  note: z.string().trim().max(2000).nullable(),
  lines: z.array(lineSchema).max(60),
});

export type QuoteActionResult = { error: string | null; id?: string };

async function context() {
  const session = await getClientSession();
  if (!session.ok) throw session.error;
  const { tenant, role } = session.data;
  if (!isClientRole(role)) throw new AppError("CRM_UNAUTHORIZED");
  if (!can(role, "settings.write")) {
    throw new AppError("CRM_UNAUTHORIZED", { detail: { reason: "Role cannot write quotes" } });
  }
  await requireFeatureEnabled(tenant.id, "core_crm", "quotes");
  const supabase = await getServerSupabase();
  if (!supabase) throw new AppError("CRM_CONFIG_MISSING");
  return { session: session.data, supabase };
}

async function caught(cause: unknown, fallback: string, tenantId?: string): Promise<string> {
  if (!(cause instanceof AppError)) throw cause;
  await failAction(cause, { tenantId, module: "quotes" });
  return cause.code === "CRM_UNAUTHORIZED" || cause.code === "CRM_VALIDATION_FAILED"
    ? userMessage(cause.code, fallback)
    : fallback;
}

export async function createQuoteAction(input: unknown): Promise<QuoteActionResult> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    const parsed = quoteSchema.safeParse(input);
    if (!parsed.success) {
      return {
        error: await failAction(
          new AppError("CRM_VALIDATION_FAILED", { detail: { issues: parsed.error.issues } }),
          { tenantId, module: "quotes" },
        ),
      };
    }
    if (parsed.data.lines.length === 0) return { error: QUOTE_REFUSED.noLine };

    const result = await createQuote(supabase, tenantId, parsed.data);
    if (!result.ok) return { error: await caught(result.error, NOT_SAVED, tenantId) };
    if (!result.data.saved) {
      const reason = result.data.reason;
      return {
        error:
          reason === "no-line"
            ? QUOTE_REFUSED.noLine
            : reason === "person"
              ? QUOTE_REFUSED.noPerson
              : reason === "service"
                ? QUOTE_REFUSED.noService
                : QUOTE_REFUSED.noTitle,
      };
    }

    const today = todayIn(session.tenant.timezone ?? "Asia/Manila");
    const savedQuote = await getQuote(supabase, tenantId, result.data.id, today);
    await recordActivity({
      tenantId,
      actor: userActor(session),
      action: "quote.created",
      targetType: "quote",
      targetLabel:
        savedQuote.ok && savedQuote.data
          ? savedQuote.data.number || savedQuote.data.title
          : parsed.data.title,
      targetId: result.data.id,
    });

    revalidatePath("/quotes");
    return { error: null, id: result.data.id };
  } catch (cause) {
    return { error: await caught(cause, NOT_SAVED, tenantId) };
  }
}

/** The quote's own lines become one template, with no customer, number or date. */
export async function saveQuoteTemplateAction(
  quoteId: string,
  name: string,
): Promise<{ error: string | null }> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(quoteId).success) return { error: QUOTE_REFUSED.notFound };

    const today = todayIn(session.tenant.timezone ?? "Asia/Manila");
    const quote = await getQuote(supabase, tenantId, quoteId, today);
    if (!quote.ok) return { error: await caught(quote.error, QUOTE_TEMPLATE_COPY.saveFailed, tenantId) };
    if (!quote.data) return { error: QUOTE_REFUSED.notFound };
    if (quote.data.lines.length === 0) return { error: QUOTE_TEMPLATE_COPY.noLines };

    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");
    const saved = await addQuoteTemplate(admin, tenantId, {
      name,
      lines: quote.data.lines.map((line) => ({
        description: line.description,
        quantity: line.quantity,
        unitPriceCents: line.unitPriceCents,
      })),
    });
    if (!saved.ok) {
      const reason =
        typeof saved.error.detail?.reason === "string" ? saved.error.detail.reason : "";
      if (reason === "full") return { error: QUOTE_TEMPLATE_COPY.full };
      return {
        error: await failAction(saved.error, { tenantId, module: "quotes" }, QUOTE_TEMPLATE_COPY.saveFailed),
      };
    }

    revalidatePath("/quotes");
    return { error: null };
  } catch (cause) {
    return { error: await caught(cause, QUOTE_TEMPLATE_COPY.saveFailed, tenantId) };
  }
}

export async function removeQuoteTemplateAction(
  templateId: string,
): Promise<{ error: string | null }> {
  let tenantId: string | undefined;
  try {
    const { session } = await context();
    tenantId = session.tenant.id;
    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const removed = await removeQuoteTemplate(admin, tenantId, templateId);
    if (!removed.ok) {
      return {
        error: await failAction(removed.error, { tenantId, module: "quotes" }, QUOTE_TEMPLATE_COPY.removeFailed),
      };
    }

    revalidatePath("/quotes");
    return { error: null };
  } catch (cause) {
    return { error: await caught(cause, QUOTE_TEMPLATE_COPY.removeFailed, tenantId) };
  }
}

export async function updateQuoteAction(
  quoteId: string,
  input: unknown,
  expectedUpdatedAt?: unknown,
): Promise<QuoteActionResult> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(quoteId).success) return { error: QUOTE_REFUSED.notFound };

    const rawExpected =
      typeof expectedUpdatedAt === "string"
        ? expectedUpdatedAt
        : input && typeof input === "object"
          ? ((input as Record<string, unknown>).expectedUpdatedAt ??
            (input as Record<string, unknown>).updatedAt)
          : undefined;
    const expected = z.string().min(1).safeParse(rawExpected);
    if (!expected.success) return { error: QUOTE_REFUSED.changed };

    const parsed = quoteSchema.safeParse(input);
    if (!parsed.success) {
      return {
        error: await failAction(
          new AppError("CRM_VALIDATION_FAILED", { detail: { issues: parsed.error.issues } }),
          { tenantId, module: "quotes" },
        ),
      };
    }

    const today = todayIn(session.tenant.timezone ?? "Asia/Manila");
    const current = await getQuote(supabase, tenantId, quoteId, today);
    if (!current.ok) return { error: await caught(current.error, NOT_SAVED, tenantId) };
    if (!current.data) return { error: QUOTE_REFUSED.notFound };
    if (current.data.updatedAt !== expected.data) return { error: QUOTE_REFUSED.changed };
    if (current.data.status !== "draft") return { error: QUOTE_REFUSED.notDraft };
    if (parsed.data.lines.length === 0) return { error: QUOTE_REFUSED.noLine };

    const result = await updateQuote(
      supabase,
      tenantId,
      quoteId,
      parsed.data,
      expected.data,
      today,
    );
    if (!result.ok) return { error: await caught(result.error, NOT_SAVED, tenantId) };
    if (!result.data.saved) {
      const reason = result.data.reason;
      return {
        error:
          reason === "no-line"
            ? QUOTE_REFUSED.noLine
            : reason === "title"
              ? QUOTE_REFUSED.noTitle
              : reason === "person"
                ? QUOTE_REFUSED.noPerson
                : reason === "service"
                  ? QUOTE_REFUSED.noService
                  : reason === "not-found"
                    ? QUOTE_REFUSED.notFound
                    : reason === "not-draft"
                      ? QUOTE_REFUSED.notDraft
                      : QUOTE_REFUSED.changed,
      };
    }

    await recordActivity({
      tenantId,
      actor: userActor(session),
      action: "quote.updated",
      targetType: "quote",
      targetLabel: current.data.number || current.data.title,
      targetId: current.data.id,
    });

    revalidatePath("/quotes");
    revalidatePath(`/quotes/${quoteId}`);
    revalidatePath(`/quotes/${quoteId}/edit`);
    return { error: null, id: quoteId };
  } catch (cause) {
    return { error: await caught(cause, NOT_SAVED, tenantId) };
  }
}

export async function copyQuoteAction(quoteId: string): Promise<QuoteActionResult> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(quoteId).success) return { error: QUOTE_REFUSED.notFound };

    const result = await copyQuote(supabase, tenantId, quoteId);
    if (!result.ok) return { error: await caught(result.error, NOT_SAVED, tenantId) };
    if (!result.data.copied) {
      return { error: result.data.reason === "not-found" ? QUOTE_REFUSED.notFound : NOT_SAVED };
    }

    const today = todayIn(session.tenant.timezone ?? "Asia/Manila");
    const copied = await getQuote(supabase, tenantId, result.data.id, today);
    await recordActivity({
      tenantId,
      actor: userActor(session),
      action: "quote.created",
      targetType: "quote",
      targetLabel: copied.ok && copied.data ? copied.data.number || copied.data.title : "Unknown quote",
      targetId: result.data.id,
    });

    revalidatePath("/quotes");
    return { error: null, id: result.data.id };
  } catch (cause) {
    return { error: await caught(cause, NOT_SAVED, tenantId) };
  }
}

const markSchema = z.enum(["sent", "accepted", "declined"]);

export async function markQuoteAction(
  quoteId: string,
  status: QuoteStatus,
): Promise<{ error: string | null }> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(quoteId).success) return { error: QUOTE_REFUSED.notFound };
    const next = markSchema.safeParse(status);
    if (!next.success) return { error: QUOTE_REFUSED.notFound };

    const today = todayIn(session.tenant.timezone ?? "Asia/Manila");
    const quote = await getQuote(supabase, tenantId, quoteId, today);
    if (!quote.ok) return { error: await caught(quote.error, NOT_SAVED, tenantId) };
    if (!quote.data) return { error: QUOTE_REFUSED.notFound };
    if (quote.data.expired && quote.data.validUntil) {
      return { error: QUOTE_CUSTOMER.ended(dateWords(quote.data.validUntil)) };
    }
    if (quote.data.answered && quote.data.answerSource === "customer") {
      return { error: QUOTE_ANSWERED.closed };
    }

    const result = await markQuote(
      supabase,
      tenantId,
      quoteId,
      next.data,
      new Date(),
      "owner",
      today,
    );
    if (!result.ok) return { error: await caught(result.error, NOT_SAVED, tenantId) };
    if (!result.data) return { error: QUOTE_REFUSED.notFound };

    if (next.data === "accepted") {
      await recordActivity({
        tenantId,
        actor: userActor(session),
        action: "quote.accepted",
        targetType: "quote",
        targetLabel: quote.data.number || quote.data.title,
        targetId: quoteId,
      });
    }

    revalidatePath("/quotes");
    revalidatePath(`/quotes/${quoteId}`);
    return { error: null };
  } catch (cause) {
    return { error: await caught(cause, NOT_SAVED, tenantId) };
  }
}

async function sendQuote(
  quoteId: string,
  newLink: boolean,
): Promise<{ error: string | null }> {
  let tenantId: string | undefined;
  try {
    const { session } = await context();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(quoteId).success) return { error: QUOTE_REFUSED.notFound };

    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");
    const from = platformFromAddress();
    if (!from) return { error: MAIL_FAILURE_WORDS.sender };

    const result = await sendQuoteToCustomer(admin, {
      tenant: session.tenant,
      quoteId,
      from,
      today: todayIn(session.tenant.timezone ?? "Asia/Manila"),
      newLink,
    });
    if (result.status === "failed") return { error: result.message };

    const supabase = await getServerSupabase();
    const sentQuote = supabase
      ? await getQuote(supabase, tenantId, quoteId, todayIn(session.tenant.timezone ?? "Asia/Manila"))
      : null;
    await recordActivity({
      tenantId,
      actor: userActor(session),
      action: "quote.sent",
      targetType: "quote",
      targetLabel: sentQuote?.ok && sentQuote.data ? sentQuote.data.number : "Quote",
      targetId: quoteId,
    });

    revalidatePath("/quotes");
    revalidatePath(`/quotes/${quoteId}`);
    return { error: null };
  } catch (cause) {
    return { error: await caught(cause, QUOTE_SEND.failed, tenantId) };
  }
}

export type DepositInvoiceResult = {
  error: string | null;
  id?: string;
  number?: string;
  existing?: boolean;
};

/**
 * One press makes one draft invoice for a share of an accepted quote. The draft
 * comes from the existing quote-to-invoice path, so it keeps the quote's client,
 * currency and quote link, and then its one line and amount become the share.
 * The quote itself does not change.
 */
export async function makeDepositInvoiceFromQuoteAction(
  quoteId: string,
  input: unknown,
): Promise<DepositInvoiceResult> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(quoteId).success) return { error: INVOICE_DEPOSIT.notFound };
    const share = z
      .object({
        percent: z.union([z.literal(30), z.literal(50), z.literal(100)]).nullable(),
        amountCents: z.number().int().positive().max(100_000_000_000).nullable(),
      })
      .safeParse(input);
    if (!share.success) return { error: INVOICE_DEPOSIT.failed };

    const currency = session.tenant.currency_code ?? null;
    const today = todayIn(session.tenant.timezone ?? "Asia/Manila");
    const quote = await getQuote(supabase, tenantId, quoteId, today);
    if (!quote.ok) {
      await failAction(quote.error, { tenantId, module: "quotes" });
      return { error: INVOICE_REFUSED.failed };
    }
    if (!quote.data) return { error: INVOICE_DEPOSIT.notFound };
    if (quote.data.status !== "accepted") return { error: INVOICE_DEPOSIT.notAccepted };

    const total = quote.data.totalCents;
    if (total <= 0) return { error: INVOICE_DEPOSIT.noValue };
    const percent = share.data.percent as DepositPercent | null;
    const shareCents = percent ? depositCents(total, percent) : (share.data.amountCents ?? 0);
    if (shareCents <= 0) return { error: INVOICE_DEPOSIT.zero };
    if (shareCents > total) {
      return { error: INVOICE_DEPOSIT.above(invoiceMoneyWords(total, currency)) };
    }

    const existing = await getInvoiceForQuote(supabase, tenantId, quoteId);
    if (!existing.ok) {
      await failAction(existing.error, { tenantId, module: "quotes" });
      return { error: INVOICE_REFUSED.failed };
    }
    if (existing.data) {
      return {
        error: existing.data.deposit
          ? INVOICE_DEPOSIT.alreadyDeposit
          : INVOICE_REFUSED.alreadyInvoiced,
        id: existing.data.id,
        number: existing.data.number,
        existing: true,
      };
    }

    const made = await createInvoiceFromQuote(supabase, tenantId, quoteId, today);
    if (!made.ok) {
      await failAction(made.error, { tenantId, module: "quotes" });
      return { error: INVOICE_DEPOSIT.failed };
    }

    const draft = await readInvoiceDraft(supabase, tenantId, made.data.id);
    if (!draft.ok || !draft.data) {
      return { error: INVOICE_DEPOSIT.shareFailed, id: made.data.id, number: made.data.number };
    }

    const saved = await updateInvoiceDraft(supabase, made.data.id, {
      expectedUpdatedAt: draft.data.updatedAt,
      note: draft.data.note,
      issueDate: draft.data.issueDate,
      dueDate: draft.data.dueDate,
      lines: [
        {
          description: depositLineWords(quote.data.number, percent),
          quantity: 1,
          unitPriceCents: shareCents,
        },
      ],
    });
    if (!saved.ok) {
      await failAction(saved.error, { tenantId, module: "quotes" });
      return { error: INVOICE_DEPOSIT.shareFailed, id: made.data.id, number: made.data.number };
    }

    revalidatePath("/invoices");
    revalidatePath(`/invoices/${made.data.id}`);
    revalidatePath("/quotes");
    revalidatePath(`/quotes/${quoteId}`);
    return { error: null, id: made.data.id, number: made.data.number };
  } catch (cause) {
    return { error: await caught(cause, INVOICE_DEPOSIT.failed, tenantId) };
  }
}

/** One press sends the quote, reusing a live link when there is one. */
export async function sendQuoteAction(quoteId: string): Promise<{ error: string | null }> {
  return sendQuote(quoteId, false);
}

/** The explicit new-link press replaces a live link with a fresh one. */
export async function makeNewQuoteLinkAction(quoteId: string): Promise<{ error: string | null }> {
  return sendQuote(quoteId, true);
}

/** One press sends one follow-up on a sent quote, at most once per day. */
export async function chaseQuoteAction(quoteId: string): Promise<{ error: string | null }> {
  let tenantId: string | undefined;
  try {
    const { session } = await context();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(quoteId).success) return { error: QUOTE_REFUSED.notFound };

    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");
    const from = platformFromAddress();
    if (!from) return { error: MAIL_FAILURE_WORDS.sender };
    const timeZone = session.tenant.timezone ?? "Asia/Manila";

    const result = await chaseQuoteToCustomer(admin, {
      tenant: session.tenant,
      quoteId,
      from,
      today: todayIn(timeZone),
      timeZone,
    });
    if (result.status === "failed") return { error: result.message };

    revalidatePath("/quotes");
    revalidatePath(`/quotes/${quoteId}`);
    return { error: null };
  } catch (cause) {
    return { error: await caught(cause, QUOTE_CHASE.failed, tenantId) };
  }
}

/** The person picker on the new quote form. */
export async function searchQuotePeople(input: string) {
  try {
    const search = z.string().trim().max(120).parse(input);
    const { session, supabase } = await context();
    const people = await listContactChoices(supabase, session.tenant.id, search);
    if (!people.ok) throw people.error;
    return {
      options: people.data.slice(0, 8).map((row) => ({ id: row.id, label: row.name })),
    };
  } catch (cause) {
    return { error: await caught(cause, "The list could not load. Reopen it and try again.") };
  }
}
