"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireAdminContext } from "@/lib/auth/admin-context";
import { recordAuditOrThrow } from "@/lib/db/audit";
import { setSystemSetting } from "@/lib/db/systemSettings";
import { AppError } from "@/lib/errors";
import { N8N_BASE_URL_KEY, N8N_WRITEBACK_KEY, getN8nWritebackKey, parseN8nAddress } from "@/lib/n8n/config";
import { PLATFORM_RESEND_KEY } from "@/lib/email/resend";

export type SaveSettingResult = {
  error: string | null;
  notice: string | null;
};

export type SaveN8nAddressResult = SaveSettingResult & { value: string | null };

type AdminContext = Awaited<ReturnType<typeof requireAdminContext>>;

async function writeSetting(
  context: AdminContext,
  key: string,
  value: string,
  action: string,
  notice: string,
): Promise<SaveSettingResult> {
  const { session, supabase } = context;

  await setSystemSetting(key, value, session.userId);

  await recordAuditOrThrow(supabase, {
    actorId: session.userId,
    actorRole: session.profile.role,
    action,
    targetType: "system_setting",
    // audit_log.target_id is a uuid in the platform schema, so the setting key
    // lives in detail instead of being forced into that column.
    detail: { key, cleared: value.trim() === "" },
  });

  revalidatePath("/admin/system");
  return { error: null, notice };
}

/**
 * The only save path for the n8n address. Validation runs after the admin
 * check so a non-admin can never probe the validation copy.
 */
export async function saveN8nAddress(raw: string): Promise<SaveN8nAddressResult> {
  try {
    const context = await requireAdminContext();
    const parsed = parseN8nAddress(raw);
    if (!parsed.ok) {
      return { error: parsed.error, notice: null, value: null };
    }

    const outcome = await writeSetting(
      context,
      N8N_BASE_URL_KEY,
      parsed.value,
      "n8n_base_url_changed",
      "n8n address saved.",
    );
    if (outcome.error) {
      return { error: outcome.error, notice: null, value: null };
    }
    return { error: null, notice: outcome.notice, value: parsed.value };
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

export async function saveN8nWritebackKey(raw: string): Promise<SaveSettingResult> {
  try {
    const context = await requireAdminContext();
    const parsed = raw.trim();
    if (parsed && parsed.length < 16) {
      return {
        error: "The key must be at least 16 characters. Generate one or paste the full key.",
        notice: null,
      };
    }

    return await writeSetting(
      context,
      N8N_WRITEBACK_KEY,
      parsed,
      "n8n_writeback_key_changed",
      "Write-back key saved. Update the key in the n8n workflows to match.",
    );
  } catch (cause) {
    return {
      error:
        cause instanceof AppError ? `${cause.code}: ${cause.message}` : "The key was not saved.",
      notice: null,
    };
  }
}

/** A generated key never touches the database until Save, so it can be reviewed. */
export async function generateN8nWritebackKey(): Promise<{
  key: string | null;
  error: string | null;
}> {
  try {
    await requireAdminContext();
    return { key: randomBytes(24).toString("base64url"), error: null };
  } catch (cause) {
    return {
      key: null,
      error:
        cause instanceof AppError ? `${cause.code}: ${cause.message}` : "A key was not generated.",
    };
  }
}

export async function copyN8nWritebackKey(): Promise<{ value: string | null; error: string | null }> {
  try {
    const { session, supabase } = await requireAdminContext();
    const value = await getN8nWritebackKey();
    if (!value) {
      return { value: null, error: "No write-back key is set yet." };
    }

    await recordAuditOrThrow(supabase, {
      actorId: session.userId,
      actorRole: session.profile.role,
      action: "n8n_writeback_key_copied",
      targetType: "system_setting",
      detail: { key: N8N_WRITEBACK_KEY },
    });

    return { value, error: null };
  } catch (cause) {
    return {
      value: null,
      error:
        cause instanceof AppError ? `${cause.code}: ${cause.message}` : "The key was not copied.",
    };
  }
}

export async function saveResendKey(raw: string): Promise<SaveSettingResult> {
  try {
    const context = await requireAdminContext();
    const parsed = raw.trim();
    if (parsed && !parsed.startsWith("re_")) {
      return { error: "A Resend key starts with re_. Check the key.", notice: null };
    }

    return await writeSetting(
      context,
      PLATFORM_RESEND_KEY,
      parsed,
      "resend_api_key_changed",
      "Resend key saved.",
    );
  } catch (cause) {
    return {
      error:
        cause instanceof AppError ? `${cause.code}: ${cause.message}` : "The key was not saved.",
      notice: null,
    };
  }
}
