"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdminContext } from "@/lib/auth/admin-context";
import { backfillBookingLinks } from "@/lib/db/booking-link-backfill";
import { recordAuditOrThrow } from "@/lib/db/audit";
import { getSystemSetting, resolveSecretSetting, setSystemSetting } from "@/lib/db/systemSettings";
import { AppError } from "@/lib/errors";
import type { SettingsState } from "@/lib/forms/states";
import {
  TURNSTILE_SECRET_ENV,
  TURNSTILE_SECRET_KEY,
  TURNSTILE_SITE_KEY,
} from "@/lib/auth/turnstile";
import { N8N_BASE_URL_KEY, N8N_WRITEBACK_KEY, getN8nWritebackKey, parseN8nAddress } from "@/lib/n8n/config";
import { PLATFORM_RESEND_KEY } from "@/lib/email/resend";
import { parseMailLimitValue, mailLimitRow } from "@/lib/mail/limit-rows";
import { APP_ORIGIN } from "@/lib/onboarding";
import { getAdminSupabase } from "@/lib/supabase/admin";

export type SaveSettingResult = {
  error: string | null;
  notice: string | null;
};

export type SaveN8nAddressResult = SaveSettingResult & { value: string | null };

export type SaveMailLimitResult = { error: string | null; value: number | null };

export type BackfillLinksResult = {
  error: string | null;
  notice: string | null;
};

export async function backfillBookingLinksAction(): Promise<BackfillLinksResult> {
  try {
    const context = await requireAdminContext();
    const admin = getAdminSupabase();
    if (!admin) {
      return {
        error: "The service role client is not configured, so no link was filled.",
        notice: null,
      };
    }

    const result = await backfillBookingLinks(admin, APP_ORIGIN);

    await recordAuditOrThrow({
      actorId: context.session.userId,
      actorRole: context.session.profile.role,
      action: "tenant.booking_links_backfilled",
      targetType: "tenant",
      detail: { filled: result.updated, skipped: result.skipped },
    });

    revalidatePath("/admin/system");
    return {
      error: null,
      notice: `${result.updated} booking ${result.updated === 1 ? "link" : "links"} filled. ${result.skipped} already set.`,
    };
  } catch (cause) {
    return {
      error:
        cause instanceof AppError
          ? `${cause.code}: ${cause.message}`
          : "The booking links were not filled.",
      notice: null,
    };
  }
}

type AdminContext = Awaited<ReturnType<typeof requireAdminContext>>;

async function writeSetting(
  context: AdminContext,
  key: string,
  value: string,
  action: string,
  notice: string,
  options: { encrypted?: boolean; detail?: Record<string, unknown> } = {},
): Promise<SaveSettingResult> {
  const { session } = context;

  await setSystemSetting(key, value, session.userId, options);

  await recordAuditOrThrow({
    actorId: session.userId,
    actorRole: session.profile.role,
    action,
    targetType: "system_setting",
    // audit_log.target_id is a uuid in the platform schema, so the setting key
    // lives in detail instead of being forced into that column.
    detail: { key, cleared: value.trim() === "", ...options.detail },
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
      { encrypted: true },
    );
  } catch (cause) {
    return {
      error:
        cause instanceof AppError ? `${cause.code}: ${cause.message}` : "The key was not saved.",
      notice: null,
    };
  }
}

const mailLimitSchema = z.object({
  key: z.string().max(64),
  value: z.string().max(16),
});

/**
 * One mail limit. The admin check runs before the row lookup and the range
 * check, so a non-admin can never probe the validation copy. A saved value is
 * plain digits, because the gate reads the key with `^[0-9]{1,9}$`.
 */
export async function saveMailLimit(key: string, raw: string): Promise<SaveMailLimitResult> {
  try {
    const context = await requireAdminContext();
    const parsedInput = mailLimitSchema.safeParse({ key, value: raw });
    if (!parsedInput.success) {
      return { error: "That is not a mail limit this page can change.", value: null };
    }

    const row = mailLimitRow(parsedInput.data.key);
    if (!row) {
      return { error: "That is not a mail limit this page can change.", value: null };
    }

    const parsed = parseMailLimitValue(row, parsedInput.data.value);
    if (!parsed.ok) return { error: parsed.error, value: null };

    const stored = await getSystemSetting(row.key);
    const outcome = await writeSetting(
      context,
      row.key,
      String(parsed.value),
      "mail_limit_changed",
      "Mail limit saved.",
      { detail: { label: row.label, from: stored, to: String(parsed.value) } },
    );
    if (outcome.error) return { error: outcome.error, value: null };

    return { error: null, value: parsed.value };
  } catch (cause) {
    return {
      error:
        cause instanceof AppError ? `${cause.code}: ${cause.message}` : "The mail limit was not saved.",
      value: null,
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
    const { session } = await requireAdminContext();
    const value = await getN8nWritebackKey();
    if (!value) {
      return { value: null, error: "No write-back key is set yet." };
    }

    await recordAuditOrThrow({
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
      { encrypted: true },
    );
  } catch (cause) {
    return {
      error:
        cause instanceof AppError ? `${cause.code}: ${cause.message}` : "The key was not saved.",
      notice: null,
    };
  }
}

const turnstileSchema = z.object({
  siteKey: z.string().max(256),
  secretKey: z.string().max(512),
});

export async function saveTurnstileConfig(
  _previous: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  try {
    const context = await requireAdminContext();
    const parsed = turnstileSchema.safeParse({
      siteKey: formData.get("siteKey"),
      secretKey: formData.get("secretKey"),
    });
    if (!parsed.success) {
      return { error: "Check the keys and try again.", notice: null, fields: {} };
    }

    const siteKey = parsed.data.siteKey.trim();
    const secretKey = parsed.data.secretKey.trim();
    if (!siteKey) {
      return { error: "Enter the Turnstile site key.", notice: null, fields: {} };
    }

    if (!secretKey) {
      const current = await resolveSecretSetting(TURNSTILE_SECRET_KEY, TURNSTILE_SECRET_ENV);
      if (!current.value) {
        return { error: "Enter both the site key and the secret key.", notice: null, fields: {} };
      }
    }

    const writes = [
      setSystemSetting(TURNSTILE_SITE_KEY, siteKey, context.session.userId),
    ];
    if (secretKey) {
      writes.push(
        setSystemSetting(TURNSTILE_SECRET_KEY, secretKey, context.session.userId, {
          encrypted: true,
        }),
      );
    }
    await Promise.all(writes);

    await recordAuditOrThrow({
      actorId: context.session.userId,
      actorRole: context.session.profile.role,
      action: "turnstile_keys_changed",
      targetType: "system_setting",
      detail: { siteKey, secretChanged: Boolean(secretKey) },
    });

    revalidatePath("/admin/system");
    return { error: null, notice: "Turnstile keys saved.", fields: {} };
  } catch (cause) {
    return {
      error:
        cause instanceof AppError
          ? `${cause.code}: ${cause.message}`
          : "The Turnstile keys were not saved.",
      notice: null,
      fields: {},
    };
  }
}
