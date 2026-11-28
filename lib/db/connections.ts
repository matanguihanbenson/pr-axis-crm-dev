import "server-only";

import { AppError } from "@/lib/errors";
import {
  listProviders,
  providerIsActionable,
  type Provider,
  type ProviderStatus,
} from "@/lib/providers/registry";
import type { OAuthTokens } from "@/lib/providers/adapter";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { decryptCredential, encryptCredential } from "@/lib/utils/crypto";
import { getSecretSystemSetting, setSystemSetting } from "./systemSettings";

/**
 * The one token store. Tenant tokens live in tenant_credentials.payload;
 * platform tokens live in system_settings under one key per provider family,
 * encrypted with the same helper. No other code reads or writes either.
 */

export type ConnectionScope =
  | { kind: "platform" }
  | { kind: "tenant"; tenantId: string };

export type ConnectionStatus =
  | "connected"
  | "needs_reconnect"
  | "revoked"
  | "error"
  | "not_connected";

export const PLATFORM_TOKEN_KEYS = {
  google: "google_oauth_tokens",
  meta: "meta_oauth_tokens",
} as const;

export const PLATFORM_PROVIDERS = ["facebook", "gmail", "whatsapp"] as const;

type Family = keyof typeof PLATFORM_TOKEN_KEYS;

function familyOf(slug: string): Family | null {
  if (slug === "google" || slug === "gmail") return "google";
  if (slug === "facebook" || slug === "whatsapp") return "meta";
  return null;
}

function scopeKey(scope: ConnectionScope): string {
  return scope.kind === "platform" ? "platform" : scope.tenantId;
}

type TokenMap = Record<string, OAuthTokens>;

async function readPlatformMap(family: Family): Promise<TokenMap> {
  try {
    const raw = await getSecretSystemSetting(PLATFORM_TOKEN_KEYS[family]);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as TokenMap;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    // A key change or a corrupt row is "no usable connection", never a crash.
    return {};
  }
}

async function writePlatformMap(
  family: Family,
  map: TokenMap,
  actorId: string,
): Promise<void> {
  const entries = Object.keys(map).length;
  await setSystemSetting(
    PLATFORM_TOKEN_KEYS[family],
    entries === 0 ? "" : JSON.stringify(map),
    actorId,
    { encrypted: true },
  );
}

export async function getConnectionTokens(
  scope: ConnectionScope,
  provider: string,
): Promise<OAuthTokens | null> {
  const admin = getAdminSupabase();
  if (!admin) return null;

  if (scope.kind === "platform") {
    const family = familyOf(provider);
    if (!family) return null;
    return (await readPlatformMap(family))[provider] ?? null;
  }

  const { data } = await admin
    .from("tenant_credentials")
    .select("payload")
    .eq("tenant_id", scope.tenantId)
    .eq("provider", provider)
    .not("payload", "is", null)
    .maybeSingle<{ payload: string }>();

  if (!data?.payload) return null;
  try {
    return JSON.parse(decryptCredential(data.payload)) as OAuthTokens;
  } catch {
    return null;
  }
}

export async function saveConnectionTokens(
  scope: ConnectionScope,
  provider: string,
  tokens: OAuthTokens,
  identity: { accountId: string; label: string } | undefined,
  actorId: string,
): Promise<void> {
  if (scope.kind === "platform") {
    const family = familyOf(provider);
    if (!family) {
      throw new AppError("CRM_PROVIDER_UNAVAILABLE", { detail: { provider } });
    }
    const map = await readPlatformMap(family);
    // The platform store has no credential row to hold the label, so the
    // identity travels inside the encrypted token blob.
    map[provider] = {
      ...tokens,
      extra: {
        ...tokens.extra,
        ...(identity ? { accountLabel: identity.label, accountId: identity.accountId } : {}),
      },
    };
    await writePlatformMap(family, map, actorId);
    return;
  }

  const admin = getAdminSupabase();
  if (!admin) throw new AppError("CRM_CONFIG_MISSING");

  // A token refresh keeps the identity that is already stored.
  let accountId = identity?.accountId ?? null;
  let label = identity?.label ?? null;
  if (!identity) {
    const { data } = await admin
      .from("tenant_credentials")
      .select("provider_account_id, provider_account_label")
      .eq("tenant_id", scope.tenantId)
      .eq("provider", provider)
      .not("payload", "is", null)
      .maybeSingle<{ provider_account_id: string | null; provider_account_label: string | null }>();
    accountId = data?.provider_account_id ?? null;
    label = data?.provider_account_label ?? null;
  }

  const { error } = await admin.rpc("save_oauth_credential", {
    p_tenant_id: scope.tenantId,
    p_provider: provider,
    p_payload: encryptCredential(JSON.stringify(tokens)),
    p_provider_account_id: accountId,
    p_provider_account_label: label,
    p_status: "connected",
  });
  if (error) {
    throw new AppError("CRM_VALIDATION_FAILED", { detail: { reason: error.message } });
  }
}

export async function clearConnectionTokens(
  scope: ConnectionScope,
  provider: string,
  actorId: string,
): Promise<void> {
  if (scope.kind === "platform") {
    const family = familyOf(provider);
    if (!family) return;
    const map = await readPlatformMap(family);
    delete map[provider];
    await writePlatformMap(family, map, actorId);
    return;
  }

  const admin = getAdminSupabase();
  if (!admin) throw new AppError("CRM_CONFIG_MISSING");
  const { error } = await admin
    .from("tenant_credentials")
    .delete()
    .eq("tenant_id", scope.tenantId)
    .eq("provider", provider)
    .not("payload", "is", null);
  if (error) {
    throw new AppError("CRM_VALIDATION_FAILED", { detail: { reason: error.message } });
  }
}

export async function markNeedsReconnect(
  scope: ConnectionScope,
  provider: string,
): Promise<void> {
  if (scope.kind === "platform") return;
  const admin = getAdminSupabase();
  if (!admin) return;
  await admin
    .from("tenant_credentials")
    .update({ status: "needs_reconnect" })
    .eq("tenant_id", scope.tenantId)
    .eq("provider", provider)
    .not("payload", "is", null);
}

export type ConnectionView = {
  provider: Provider;
  registryStatus: ProviderStatus;
  connectionStatus: ConnectionStatus;
  accountLabel: string | null;
  accountId: string | null;
  authMethods: Provider["authMethods"];
  manualFields: Provider["manualFields"];
};

/**
 * Every provider the scope can see, with its connection state. One query per
 * store, never one per provider.
 */
export async function listConnectionViews(
  scope: ConnectionScope,
  providers: Provider[],
): Promise<ConnectionView[]> {
  const admin = getAdminSupabase();
  if (!admin) return [];

  if (scope.kind === "platform") {
    const rows = await Promise.all(
      providers.map(async (provider) => {
        const tokens = await getConnectionTokens(scope, provider.id);
        return [provider.id, tokens] as const;
      }),
    );
    const byProvider = new Map(rows);
    return providers.map((provider) => {
      const tokens = byProvider.get(provider.id) ?? null;
      return {
        provider,
        registryStatus: provider.status,
        connectionStatus: tokens ? "connected" : "not_connected",
        accountLabel:
          tokens?.extra.accountLabel ?? tokens?.extra.pageName ?? null,
        accountId: tokens?.extra.accountId ?? tokens?.extra.pageId ?? null,
        authMethods: provider.authMethods,
        manualFields: provider.manualFields,
      };
    });
  }

  const { data } = await admin
    .from("tenant_credentials")
    .select("provider, status, provider_account_id, provider_account_label")
    .eq("tenant_id", scope.tenantId)
    .not("payload", "is", null)
    .returns<
      Array<{
        provider: string;
        status: string;
        provider_account_id: string | null;
        provider_account_label: string | null;
      }>
    >();

  const byProvider = new Map((data ?? []).map((row) => [row.provider, row]));

  return providers.map((provider) => {
    const row = byProvider.get(provider.id);
    return {
      provider,
      registryStatus: provider.status,
      connectionStatus: (row?.status as ConnectionStatus | undefined) ?? "not_connected",
      accountLabel: row?.provider_account_label ?? null,
      accountId: row?.provider_account_id ?? null,
      authMethods: provider.authMethods,
      manualFields: provider.manualFields,
    };
  });
}

/** The list every Connections surface renders, in one place. */
export async function loadConnections(scope: ConnectionScope): Promise<{
  views: ConnectionView[];
  providers: Provider[];
}> {
  const providers = await listProviders();
  const visible = visibleProvidersFor(providers, scope);
  return { views: await listConnectionViews(scope, visible), providers: visible };
}

/** The providers a surface lists: tenant connections, or the platform's own. */
export function visibleProvidersFor(
  providers: Provider[],
  scope: ConnectionScope,
): Provider[] {
  if (scope.kind === "platform") {
    return providers.filter((provider) =>
      (PLATFORM_PROVIDERS as readonly string[]).includes(provider.id),
    );
  }
  return providers.filter((provider) => providerIsActionable(provider, scope.tenantId));
}

export function scopeLabel(scope: ConnectionScope): string {
  return scope.kind === "platform" ? "platform" : scope.tenantId;
}

export { scopeKey };
