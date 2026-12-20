"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can, isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { addRecordFile, removeRecordFile } from "@/lib/db/record-files";
import { AppError } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import { guardAction } from "@/lib/http/action-guard";
import { RECORD_FILE, type RecordFileTarget } from "@/lib/record-files";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";

const targetSchema = z.union([
  z.object({ kind: z.literal("contact"), id: z.uuid() }),
  z.object({ kind: z.literal("company"), id: z.uuid() }),
]);

async function context() {
  const session = await getClientSession();
  if (!session.ok) throw session.error;
  if (!isClientRole(session.data.role) || !can(session.data.role, "contacts.write")) {
    throw new AppError("CRM_UNAUTHORIZED", { detail: { reason: "Role cannot write record files" } });
  }
  await requireFeatureEnabled(session.data.tenant.id, "core_crm", "contacts");
  const supabase = await getServerSupabase();
  if (!supabase) throw new AppError("CRM_CONFIG_MISSING");
  return { session: session.data, supabase };
}

function targetPath(target: RecordFileTarget): string {
  return target.kind === "contact" ? `/contacts/${target.id}` : `/companies/${target.id}`;
}

export async function uploadRecordFileAction(
  target: unknown,
  formData: FormData,
): Promise<{ error: string | null }> {
  let tenantId: string | undefined;
  try {
    const { session } = await context();
    tenantId = session.tenant.id;
    const parsed = targetSchema.safeParse(target);
    if (!parsed.success) return { error: RECORD_FILE.recordNotFound };

    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) return { error: RECORD_FILE.choose };

    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const guarded = await guardAction(
      {
        scope: "record-file",
        key: session.userId,
        limit: 30,
        windowMs: 60_000,
        maxBytes: 4 * 1024,
        payload: { target: parsed.data, name: file.name, size: file.size, type: file.type },
        timeoutMs: 60_000,
      },
      () => addRecordFile(admin, tenantId!, parsed.data, session.userId, file),
    );
    if (!guarded.ok) {
      return {
        error: await failAction(new AppError("CRM_RATE_LIMITED"), { tenantId, module: "contacts" }),
      };
    }
    const result = guarded.value;
    if (!result.ok) {
      if (result.cause) await failAction(result.cause, { tenantId, module: "contacts" });
      return { error: result.error };
    }

    revalidatePath(targetPath(parsed.data));
    return { error: null };
  } catch (cause) {
    if (cause instanceof AppError) {
      await failAction(cause, { tenantId, module: "contacts" });
    }
    return { error: RECORD_FILE.failed };
  }
}

export async function deleteRecordFileAction(
  fileId: string,
): Promise<{ error: string | null }> {
  let tenantId: string | undefined;
  try {
    const { session } = await context();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(fileId).success) return { error: RECORD_FILE.fileNotFound };

    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const result = await removeRecordFile(admin, tenantId, fileId);
    if (!result.ok) {
      if (result.cause) await failAction(result.cause, { tenantId, module: "contacts" });
      return { error: result.error };
    }

    revalidatePath(targetPath(result.data.target));
    return { error: null };
  } catch (cause) {
    if (cause instanceof AppError) {
      await failAction(cause, { tenantId, module: "contacts" });
    }
    return { error: RECORD_FILE.removeFailed };
  }
}
