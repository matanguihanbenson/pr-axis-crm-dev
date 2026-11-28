"use server";

import { revalidatePath } from "next/cache";
import { requireAdminContext } from "@/lib/auth/admin-context";
import { recordAudit } from "@/lib/db/audit";
import { setSystemSetting } from "@/lib/db/systemSettings";
import { AppError } from "@/lib/errors";
import { N8N_BASE_URL_KEY, parseN8nAddress } from "@/lib/n8n/config";

export type SaveN8nAddressResult = {
  error: string | null;
  notice: string | null;
  value: string | null;
};

/**
 * The only save path for the n8n address. Validation runs after the admin
 * check so a non-admin can never probe the validation copy.
 */
export async function saveN8nAddress(raw: string): Promise<SaveN8nAddressResult> {
  try {
    const { session, supabase } = await requireAdminContext();

    const parsed = parseN8nAddress(raw);
    if (!parsed.ok) {
      return { error: parsed.error, notice: null, value: null };
    }

    await setSystemSetting(N8N_BASE_URL_KEY, parsed.value, session.userId);

    await recordAudit(supabase, {
      actorId: session.userId,
      actorRole: session.profile.role,
      action: "n8n_base_url_changed",
      targetType: "system_setting",
      // audit_log.target_id is a uuid in the platform schema, so the setting
      // key lives in detail instead of being forced into that column.
      detail: { key: N8N_BASE_URL_KEY, cleared: parsed.value === "" },
    });

    revalidatePath("/admin/system");
    return { error: null, notice: "n8n address saved.", value: parsed.value };
  } catch (cause) {
    return {
      error:
        cause instanceof AppError
          ? `${cause.code}: ${cause.message}`
          : "The n8n address was not saved.",
      notice: null,
      value: null,
    };
  }
}
