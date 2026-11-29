"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdminContext } from "@/lib/auth/admin-context";
import { recordAuditOrThrow } from "@/lib/db/audit";
import { setSystemSetting } from "@/lib/db/systemSettings";
import { AppError, describeError } from "@/lib/errors";
import {
  GOOGLE_CLIENT_ID_KEY,
  GOOGLE_CLIENT_SECRET_KEY,
  META_APP_ID_KEY,
  META_APP_SECRET_KEY,
  META_LOGIN_CONFIG_ID_KEY,
} from "@/lib/oauth/apps";
import {
  addProvider,
  deleteProvider,
  PROVIDER_STATUSES,
  setProviderStatus,
  type ProviderStatus,
} from "@/lib/providers/registry";
import type { SettingsState } from "@/lib/forms/states";

/** Every registry and provider-app action answers in the shared form state. */
type SaveSettingResult = SettingsState;

const appSchema = z.object({
  family: z.enum(["google", "meta"]),
  clientId: z.string().max(256).optional(),
  clientSecret: z.string().max(512).optional(),
  loginConfigId: z.string().max(64).optional(),
});

/**
 * Provider app credentials, one form per family. An empty secret keeps the
 * stored one; the client id is public and saved as typed.
 */
export async function saveProviderApp(
  _previous: SaveSettingResult,
  formData: FormData,
): Promise<SaveSettingResult> {
  try {
    const context = await requireAdminContext();
    const parsed = appSchema.safeParse({
      family: formData.get("family"),
      clientId: formData.get("clientId") ?? undefined,
      clientSecret: formData.get("clientSecret") ?? undefined,
      loginConfigId: formData.get("loginConfigId") ?? undefined,
    });
    if (!parsed.success) {
      return { error: "Check the fields and try again.", notice: null, fields: {} };
    }

    const { family, clientId, clientSecret, loginConfigId } = parsed.data;
    const writes: Array<Promise<unknown>> = [];

    if (family === "google") {
      if (clientId !== undefined) {
        writes.push(setSystemSetting(GOOGLE_CLIENT_ID_KEY, clientId, context.session.userId));
      }
      if (clientSecret?.trim()) {
        writes.push(
          setSystemSetting(GOOGLE_CLIENT_SECRET_KEY, clientSecret, context.session.userId, {
            encrypted: true,
          }),
        );
      }
    } else {
      if (clientId !== undefined) {
        writes.push(setSystemSetting(META_APP_ID_KEY, clientId, context.session.userId));
      }
      if (clientSecret?.trim()) {
        writes.push(
          setSystemSetting(META_APP_SECRET_KEY, clientSecret, context.session.userId, {
            encrypted: true,
          }),
        );
      }
      if (loginConfigId !== undefined) {
        writes.push(
          setSystemSetting(META_LOGIN_CONFIG_ID_KEY, loginConfigId, context.session.userId),
        );
      }
    }

    await Promise.all(writes);

    await recordAuditOrThrow(context.supabase, {
      actorId: context.session.userId,
      actorRole: context.session.profile.role,
      action: "provider_app_saved",
      targetType: "system_setting",
      detail: { family, secretChanged: Boolean(clientSecret?.trim()) },
    });

    revalidatePath("/admin/system");
    return { error: null, notice: "Provider app saved.", fields: {} };
  } catch (cause) {
    if (cause instanceof AppError) return { error: describeError(cause), notice: null, fields: {} };
    return { error: "The provider app could not be saved.", notice: null, fields: {} };
  }
}

const registrySchema = z.object({
  id: z.string().min(1).max(64),
  status: z.enum(PROVIDER_STATUSES as [ProviderStatus, ...ProviderStatus[]]),
  statusMessage: z.string().max(500).optional(),
  enabledFor: z.string().max(4000).optional(),
});

function parseIds(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(/[\s,]+/)
    .map((value) => value.trim())
    .filter(Boolean);
}

export async function saveProviderRow(
  _previous: SaveSettingResult,
  formData: FormData,
): Promise<SaveSettingResult> {
  try {
    const context = await requireAdminContext();
    const parsed = registrySchema.safeParse({
      id: formData.get("id"),
      status: formData.get("status"),
      statusMessage: formData.get("statusMessage") ?? undefined,
      enabledFor: formData.get("enabledFor") ?? undefined,
    });
    if (!parsed.success) {
      return { error: "Check the status and try again.", notice: null, fields: {} };
    }

    await setProviderStatus(parsed.data.id, parsed.data.status, {
      enabledFor: parsed.data.enabledFor === undefined ? undefined : parseIds(parsed.data.enabledFor),
      statusMessage: parsed.data.statusMessage?.trim() || null,
    });

    await recordAuditOrThrow(context.supabase, {
      actorId: context.session.userId,
      actorRole: context.session.profile.role,
      action: "provider_status_changed",
      targetType: "provider",
      detail: {
        provider: parsed.data.id,
        status: parsed.data.status,
        enabledFor: parseIds(parsed.data.enabledFor),
      },
    });

    revalidatePath("/admin/system");
    revalidatePath("/settings");
    return { error: null, notice: `${parsed.data.id} is ${parsed.data.status}.`, fields: {} };
  } catch (cause) {
    if (cause instanceof AppError) return { error: describeError(cause), notice: null, fields: {} };
    return { error: "The provider row could not be saved.", notice: null, fields: {} };
  }
}

const addSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/, "Use lowercase letters, numbers and hyphens."),
  name: z.string().min(1).max(80),
  category: z.enum(["telephony", "email", "calendar", "social", "messaging", "payment"]),
  capabilities: z.string().max(400),
  authMethods: z.string().max(40),
  status: z.enum(PROVIDER_STATUSES as [ProviderStatus, ...ProviderStatus[]]),
});

export async function addProviderRow(
  _previous: SaveSettingResult,
  formData: FormData,
): Promise<SaveSettingResult> {
  try {
    const context = await requireAdminContext();
    const parsed = addSchema.safeParse({
      id: String(formData.get("id") ?? "").trim().toLowerCase(),
      name: formData.get("name"),
      category: formData.get("category"),
      capabilities: formData.get("capabilities") ?? "",
      authMethods: formData.get("authMethods") ?? "",
      status: formData.get("status"),
    });
    if (!parsed.success) {
      return {
        error: parsed.error.issues[0]?.message ?? "Check the fields and try again.",
        notice: null,
        fields: {},
      };
    }

    const authMethods = parseIds(parsed.data.authMethods).filter(
      (method) => method === "oauth" || method === "manual",
    );
    if (authMethods.length === 0) {
      return { error: "Choose at least one auth method.", notice: null, fields: {} };
    }

    await addProvider({
      id: parsed.data.id,
      name: parsed.data.name,
      category: parsed.data.category,
      authMethods,
      capabilities: parseIds(parsed.data.capabilities),
      status: parsed.data.status,
      statusMessage: null,
    });

    await recordAuditOrThrow(context.supabase, {
      actorId: context.session.userId,
      actorRole: context.session.profile.role,
      action: "provider_added",
      targetType: "provider",
      detail: { provider: parsed.data.id },
    });

    revalidatePath("/admin/system");
    return { error: null, notice: `${parsed.data.name} was added.`, fields: {} };
  } catch (cause) {
    if (cause instanceof AppError) return { error: describeError(cause), notice: null, fields: {} };
    return { error: "The provider could not be added.", notice: null, fields: {} };
  }
}

export async function removeProviderRow(id: string): Promise<SaveSettingResult> {
  try {
    const context = await requireAdminContext();
    await deleteProvider(id);
    await recordAuditOrThrow(context.supabase, {
      actorId: context.session.userId,
      actorRole: context.session.profile.role,
      action: "provider_removed",
      targetType: "provider",
      detail: { provider: id },
    });
    revalidatePath("/admin/system");
    return { error: null, notice: `${id} was removed.`, fields: {} };
  } catch (cause) {
    if (cause instanceof AppError) return { error: describeError(cause), notice: null, fields: {} };
    return { error: "The provider could not be removed.", notice: null, fields: {} };
  }
}
