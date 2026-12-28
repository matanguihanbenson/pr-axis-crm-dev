"use server";

import { revalidatePath } from "next/cache";
import { getClientSession } from "@/lib/auth/session";
import { can } from "@/lib/auth/roles";
import { deleteRecord, restoreDeletedRecord } from "@/lib/db/recently-deleted";
import { AppError } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import {
  deletedMessage,
  RECENTLY_DELETED_COPY,
  RECENTLY_DELETED_DELETE,
  RECENTLY_DELETED_TYPES,
  restoredMessage,
  type RecentlyDeletedType,
} from "@/lib/recently-deleted";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";

export type RestoreResult = { error: string | null; message: string | null };

export async function restoreRecentlyDeletedAction(
  type: string,
  id: string,
): Promise<RestoreResult> {
  let tenantId: string | undefined;
  try {
    const session = await getClientSession();
    if (!session.ok) throw session.error;
    tenantId = session.data.tenant.id;
    if (!can(session.data.role, "contacts.write")) {
      throw new AppError("CRM_UNAUTHORIZED", { detail: { reason: "Role cannot restore records" } });
    }
    if (!RECENTLY_DELETED_TYPES.includes(type as RecentlyDeletedType) || !id) {
      throw new AppError("CRM_VALIDATION_FAILED", { detail: { reason: "Unknown record" } });
    }

    const supabase = await getServerSupabase();
    if (!supabase) throw new AppError("CRM_CONFIG_MISSING");
    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const nameRead = await supabase
      .from(
        type === "contact" ? "contacts" : type === "project" ? "projects" : type === "invoice" ? "customer_invoices" : "quotes",
      )
      .select(type === "invoice" || type === "quote" ? "number, title" : "name")
      .eq("tenant_id", tenantId)
      .eq("id", id)
      .maybeSingle<{ name?: string | null; number?: string | null; title?: string | null }>();
    const raw = nameRead.data;
    const name =
      (type === "contact" || type === "project" ? raw?.name : raw?.number)?.trim() ||
      raw?.title?.trim() ||
      "the record";

    const restored = await restoreDeletedRecord(admin, tenantId, type as RecentlyDeletedType, id);
    if (!restored.ok) {
      await failAction(restored.error, { tenantId, module: "settings" });
      return { error: RECENTLY_DELETED_COPY.failedBody, message: null };
    }

    revalidatePath("/settings/recently-deleted");
    revalidatePath("/contacts");
    revalidatePath("/projects");
    revalidatePath("/invoices");
    revalidatePath("/quotes");
    return { error: null, message: restoredMessage(name, restored.data.linked) };
  } catch (cause) {
    if (!(cause instanceof AppError)) throw cause;
    const message = await failAction(cause, { tenantId, module: "settings" });
    return { error: message || RECENTLY_DELETED_COPY.failedBody, message: null };
  }
}

export type DeleteRecordResult = { error: string | null; message: string | null };

/** Move one project, invoice or quote to Recently deleted, through the D-625 path. */
export async function deleteRecordAction(type: string, id: string): Promise<DeleteRecordResult> {
  let tenantId: string | undefined;
  try {
    const session = await getClientSession();
    if (!session.ok) throw session.error;
    tenantId = session.data.tenant.id;
    if (!can(session.data.role, "contacts.write")) {
      throw new AppError("CRM_UNAUTHORIZED", { detail: { reason: "Role cannot delete records" } });
    }
    if (!RECENTLY_DELETED_TYPES.includes(type as RecentlyDeletedType) || !id) {
      throw new AppError("CRM_VALIDATION_FAILED", { detail: { reason: "Unknown record" } });
    }

    const supabase = await getServerSupabase();
    if (!supabase) throw new AppError("CRM_CONFIG_MISSING");
    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const deleted = await deleteRecord(
      admin,
      tenantId,
      type as RecentlyDeletedType,
      id,
      session.data.userId ?? null,
    );
    if (!deleted.ok) {
      await failAction(deleted.error, { tenantId, module: "settings" });
      return { error: RECENTLY_DELETED_DELETE.failed, message: null };
    }

    revalidatePath("/settings/recently-deleted");
    revalidatePath("/projects");
    revalidatePath("/invoices");
    revalidatePath("/quotes");
    return { error: null, message: deletedMessage(deleted.data.name) };
  } catch (cause) {
    if (!(cause instanceof AppError)) throw cause;
    const message = await failAction(cause, { tenantId, module: "settings" });
    return { error: message || RECENTLY_DELETED_DELETE.failed, message: null };
  }
}
