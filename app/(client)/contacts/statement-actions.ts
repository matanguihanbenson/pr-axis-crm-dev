"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import {
  clearContactStatementToken,
  saveContactStatementToken,
} from "@/lib/db/contact-statements";
import { CONTACT_STATEMENT, statementLink } from "@/lib/contact-statement";
import { AppError, userMessage } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import { getServerSupabase } from "@/lib/supabase/server";

const contactIdSchema = z.uuid();

async function context() {
  const session = await getClientSession();
  if (!session.ok) throw session.error;
  if (!can(session.data.role, "contacts.write")) {
    throw new AppError("CRM_UNAUTHORIZED", { detail: { reason: "Role cannot write contacts" } });
  }
  await requireFeatureEnabled(session.data.tenant.id, "core_crm", "contacts");
  await requireFeatureEnabled(session.data.tenant.id, "core_crm", "quotes");
  const supabase = await getServerSupabase();
  if (!supabase) throw new AppError("CRM_CONFIG_MISSING");
  return { session: session.data, supabase };
}

async function statementCatch(cause: unknown, fallbackCopy: string): Promise<string> {
  if (!(cause instanceof AppError)) throw cause;
  await failAction(cause, { module: "contacts" });
  return cause.code === "CRM_UNAUTHORIZED" ? userMessage(cause.code) : fallbackCopy;
}

/** Make the contact's statement link once, or return the link it already has. */
export async function makeStatementLinkAction(
  contactId: string,
): Promise<{ link?: string; error?: string }> {
  let tenantId: string | undefined;
  try {
    const parsed = contactIdSchema.safeParse(contactId);
    if (!parsed.success) return { error: CONTACT_STATEMENT.linkFailed };
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    const token = randomBytes(24).toString("hex");
    const saved = await saveContactStatementToken(supabase, tenantId, parsed.data, token);
    if (!saved.ok) throw saved.error;
    if (!saved.data) return { error: CONTACT_STATEMENT.linkFailed };
    revalidatePath(`/contacts/${parsed.data}`);
    revalidatePath(`/contacts/${parsed.data}/statement`);
    return { link: statementLink(saved.data) };
  } catch (cause) {
    return { error: await statementCatch(cause, CONTACT_STATEMENT.linkFailed) };
  }
}

/** Turning the link off removes the token, so the old link matches nothing. */
export async function turnOffStatementLinkAction(
  contactId: string,
): Promise<{ error?: string }> {
  let tenantId: string | undefined;
  try {
    const parsed = contactIdSchema.safeParse(contactId);
    if (!parsed.success) return { error: CONTACT_STATEMENT.offFailed };
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    const cleared = await clearContactStatementToken(supabase, tenantId, parsed.data);
    if (!cleared.ok) throw cleared.error;
    if (!cleared.data) return { error: CONTACT_STATEMENT.offFailed };
    revalidatePath(`/contacts/${parsed.data}`);
    revalidatePath(`/contacts/${parsed.data}/statement`);
    return {};
  } catch (cause) {
    return { error: await statementCatch(cause, CONTACT_STATEMENT.offFailed) };
  }
}
