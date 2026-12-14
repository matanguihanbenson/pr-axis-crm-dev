"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can, isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { listContactChoices } from "@/lib/db/contacts";
import { QUOTE_REFUSED, type QuoteStatus } from "@/lib/quotes-words";
import { createQuote, markQuote } from "@/lib/db/quotes";
import { AppError, userMessage } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import { getServerSupabase } from "@/lib/supabase/server";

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

    const result = await markQuote(supabase, tenantId, quoteId, next.data);
    if (!result.ok) return { error: await caught(result.error, NOT_SAVED, tenantId) };
    if (!result.data) return { error: QUOTE_REFUSED.notFound };

    revalidatePath("/quotes");
    revalidatePath(`/quotes/${quoteId}`);
    return { error: null };
  } catch (cause) {
    return { error: await caught(cause, NOT_SAVED, tenantId) };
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
