"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { recordActivity, userActor } from "@/lib/db/activity";
import { AppError, toAppError } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import { contactCeilingRefusal } from "@/lib/db/contact-limits";
import { setContactArchived, setContactDeleted } from "@/lib/db/contacts";
import { setOpportunityArchived, setOpportunityDeleted } from "@/lib/db/opportunities";
import { getServerSupabase } from "@/lib/supabase/server";
import type { BulkOutcome } from "@/lib/bulk";

const idsInput = z.array(z.uuid()).min(1).max(100);

function refused(error: AppError): boolean {
  return error.code === "CRM_CONTACT_NOT_FOUND" || error.code === "CRM_UNAUTHORIZED";
}

async function bulkContext() {
  const session = await getClientSession();
  if (!session.ok) return { error: "Your session ended. Sign in and try again." } as const;
  if (!can(session.data.role, "contacts.write")) {
    return { error: "You do not have permission to change these records." } as const;
  }
  const supabase = await getServerSupabase();
  if (!supabase) return { error: "The app is not configured. Contact pr-axis." } as const;
  return { session: session.data, supabase } as const;
}

function refreshContacts() {
  revalidatePath("/contacts");
  revalidatePath("/contacts/archived");
  revalidatePath("/leads");
  revalidatePath("/pipeline");
  revalidatePath("/dashboard");
}

function refreshPipeline() {
  revalidatePath("/pipeline");
  revalidatePath("/contacts");
  revalidatePath("/dashboard");
}

export async function setContactsArchivedAction(input: {
  ids: string[];
  archived: boolean;
}): Promise<BulkOutcome> {
  const parsed = z.object({ ids: idsInput, archived: z.boolean() }).safeParse(input);
  if (!parsed.success) {
    return { error: "Choose at least one contact, then try again.", changed: 0, refused: 0 };
  }
  const { ids, archived } = parsed.data;
  let tenantId: string | undefined;
  try {
    const context = await bulkContext();
    if ("error" in context) {
      return { error: context.error ?? "Your session ended. Sign in and try again.", changed: 0, refused: ids.length };
    }
    tenantId = context.session.tenant.id;

    if (!archived) {
      const ceiling = await contactCeilingRefusal(context.supabase, tenantId, ids.length);
      if (ceiling) return { error: ceiling, changed: 0, refused: ids.length };
    }

    let changed = 0;
    let refusedCount = 0;
    for (const id of ids) {
      const result = await setContactArchived(context.supabase, tenantId, id, archived);
      if (result.ok) {
        changed += 1;
      } else if (refused(result.error)) {
        refusedCount += 1;
      } else {
        await failAction(result.error, { tenantId, module: "contacts" });
        return {
          error: "The contacts could not all be changed. Try again.",
          changed,
          refused: ids.length - changed,
        };
      }
    }

    if (changed > 0) refreshContacts();
    return { error: null, changed, refused: refusedCount };
  } catch (cause) {
    const error = toAppError(cause, "CRM_CONTACT_SAVE_FAILED");
    const message = await failAction(
      error,
      { tenantId, module: "contacts" },
      "The contacts could not be changed. Try again.",
    );
    return { error: message, changed: 0, refused: ids.length };
  }
}

export async function setContactsDeletedAction(input: {
  ids: string[];
  deleted: boolean;
}): Promise<BulkOutcome> {
  const parsed = z.object({ ids: idsInput, deleted: z.boolean() }).safeParse(input);
  if (!parsed.success) {
    return { error: "Choose at least one contact, then try again.", changed: 0, refused: 0 };
  }
  const { ids, deleted } = parsed.data;
  let tenantId: string | undefined;
  try {
    const context = await bulkContext();
    if ("error" in context) {
      return { error: context.error ?? "Your session ended. Sign in and try again.", changed: 0, refused: ids.length };
    }
    tenantId = context.session.tenant.id;
    const actor = userActor(context.session);
    const names = new Map<string, string>();
    if (deleted) {
      const labels = await context.supabase
        .from("contacts")
        .select("id, name")
        .eq("tenant_id", tenantId)
        .in("id", ids);
      for (const row of (labels.data ?? []) as Array<{ id: string; name: string }>) {
        names.set(row.id, row.name);
      }
    }

    let changed = 0;
    let refusedCount = 0;
    for (const id of ids) {
      const result = await setContactDeleted(context.supabase, tenantId, id, deleted);
      if (result.ok) {
        changed += 1;
        if (deleted) {
          await recordActivity({
            tenantId,
            actor,
            action: "contact.deleted",
            targetType: "contact",
            targetLabel: names.get(id) ?? "Unknown contact",
            targetId: id,
          });
        }
      } else if (refused(result.error)) {
        refusedCount += 1;
      } else {
        await failAction(result.error, { tenantId, module: "contacts" });
        return {
          error: "The contacts could not all be changed. Try again.",
          changed,
          refused: ids.length - changed,
        };
      }
    }

    if (changed > 0) refreshContacts();
    return { error: null, changed, refused: refusedCount };
  } catch (cause) {
    const error = toAppError(cause, "CRM_CONTACT_SAVE_FAILED");
    const message = await failAction(
      error,
      { tenantId, module: "contacts" },
      "The contacts could not be changed. Try again.",
    );
    return { error: message, changed: 0, refused: ids.length };
  }
}

export async function setOpportunitiesArchivedAction(input: {
  ids: string[];
  archived: boolean;
}): Promise<BulkOutcome> {
  const parsed = z.object({ ids: idsInput, archived: z.boolean() }).safeParse(input);
  if (!parsed.success) {
    return { error: "Choose at least one deal, then try again.", changed: 0, refused: 0 };
  }
  const { ids, archived } = parsed.data;
  let tenantId: string | undefined;
  try {
    const context = await bulkContext();
    if ("error" in context) {
      return { error: context.error ?? "Your session ended. Sign in and try again.", changed: 0, refused: ids.length };
    }
    tenantId = context.session.tenant.id;

    let changed = 0;
    let refusedCount = 0;
    for (const id of ids) {
      const result = await setOpportunityArchived(context.supabase, tenantId, id, archived);
      if (result.ok) {
        changed += 1;
      } else if (refused(result.error)) {
        refusedCount += 1;
      } else {
        await failAction(result.error, { tenantId, module: "pipeline" });
        return {
          error: "The deal could not be changed. Try again.",
          changed,
          refused: ids.length - changed,
        };
      }
    }

    if (changed > 0) refreshPipeline();
    return { error: null, changed, refused: refusedCount };
  } catch (cause) {
    const error = toAppError(cause, "CRM_PIPELINE_SAVE_FAILED");
    const message = await failAction(
      error,
      { tenantId, module: "pipeline" },
      "The deal could not be changed. Try again.",
    );
    return { error: message, changed: 0, refused: ids.length };
  }
}

export async function setOpportunitiesDeletedAction(input: {
  ids: string[];
  deleted: boolean;
}): Promise<BulkOutcome> {
  const parsed = z.object({ ids: idsInput, deleted: z.boolean() }).safeParse(input);
  if (!parsed.success) {
    return { error: "Choose at least one deal, then try again.", changed: 0, refused: 0 };
  }
  const { ids, deleted } = parsed.data;
  let tenantId: string | undefined;
  try {
    const context = await bulkContext();
    if ("error" in context) {
      return { error: context.error ?? "Your session ended. Sign in and try again.", changed: 0, refused: ids.length };
    }
    tenantId = context.session.tenant.id;
    const actor = userActor(context.session);
    const titles = new Map<string, string>();
    if (deleted) {
      const labels = await context.supabase
        .from("opportunities")
        .select("id, title")
        .eq("tenant_id", tenantId)
        .in("id", ids);
      for (const row of (labels.data ?? []) as Array<{ id: string; title: string }>) {
        titles.set(row.id, row.title);
      }
    }

    let changed = 0;
    let refusedCount = 0;
    for (const id of ids) {
      const result = await setOpportunityDeleted(context.supabase, tenantId, id, deleted);
      if (result.ok) {
        changed += 1;
        if (deleted) {
          await recordActivity({
            tenantId,
            actor,
            action: "deal.deleted",
            targetType: "deal",
            targetLabel: titles.get(id) ?? "Unknown deal",
            targetId: id,
          });
        }
      } else if (refused(result.error)) {
        refusedCount += 1;
      } else {
        await failAction(result.error, { tenantId, module: "pipeline" });
        return {
          error: "The deal could not be changed. Try again.",
          changed,
          refused: ids.length - changed,
        };
      }
    }

    if (changed > 0) refreshPipeline();
    return { error: null, changed, refused: refusedCount };
  } catch (cause) {
    const error = toAppError(cause, "CRM_PIPELINE_SAVE_FAILED");
    const message = await failAction(
      error,
      { tenantId, module: "pipeline" },
      "The deal could not be changed. Try again.",
    );
    return { error: message, changed: 0, refused: ids.length };
  }
}
