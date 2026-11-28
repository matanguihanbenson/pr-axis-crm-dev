import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import { getAdminSupabase } from "@/lib/supabase/admin";

/**
 * The integration registry. One row per provider, read by every surface; a new
 * provider is a row plus an adapter, never a change to a module.
 */

export type ProviderStatus = "available" | "beta" | "coming_soon" | "unavailable";
export const PROVIDER_STATUSES: readonly ProviderStatus[] = [
  "available",
  "beta",
  "coming_soon",
  "unavailable",
];

export type AuthMethod = "oauth" | "manual";

export type ManualField = {
  key: string;
  label: string;
  placeholder: string;
  hint: string;
  helpUrl: string;
  helpLabel: string;
};

export type ProviderOAuthConfig = {
  authorizeUrl?: string;
  tokenUrl?: string;
  revokeUrl?: string;
  apiVersion?: string;
  callbackPath: string;
  scopes: string[];
  embeddedSignup?: boolean;
};

export type Provider = {
  id: string;
  name: string;
  category: string;
  authMethods: AuthMethod[];
  capabilities: string[];
  status: ProviderStatus;
  statusMessage: string | null;
  oauth: ProviderOAuthConfig | null;
  manualFields: ManualField[] | null;
  docsUrl: string | null;
  enabledFor: string[];
};

type ProviderRow = {
  id: string;
  name: string;
  category: string;
  auth_methods: string[] | null;
  capabilities: string[] | null;
  status: string;
  status_message: string | null;
  oauth: ProviderOAuthConfig | null;
  manual_fields: ManualField[] | null;
  docs_url: string | null;
  enabled_for: string[] | null;
};

function mapRow(row: ProviderRow): Provider {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    authMethods: (row.auth_methods ?? []).filter(
      (method): method is AuthMethod => method === "oauth" || method === "manual",
    ),
    capabilities: row.capabilities ?? [],
    status: (PROVIDER_STATUSES as readonly string[]).includes(row.status)
      ? (row.status as ProviderStatus)
      : "unavailable",
    statusMessage: row.status_message,
    oauth: row.oauth,
    manualFields: row.manual_fields,
    docsUrl: row.docs_url,
    enabledFor: row.enabled_for ?? [],
  };
}

function adminClient(): SupabaseClient {
  const admin = getAdminSupabase();
  if (!admin) throw new AppError("CRM_CONFIG_MISSING");
  return admin;
}

/** Every row, regardless of status. Admin surfaces use this. */
export async function listProviders(): Promise<Provider[]> {
  const { data, error } = await adminClient()
    .from("providers")
    .select("*")
    .order("name", { ascending: true })
    .returns<ProviderRow[]>();
  if (error) {
    throw new AppError("CRM_CONFIG_MISSING", { detail: { reason: error.message } });
  }
  return (data ?? []).map(mapRow);
}

export async function getProvider(id: string): Promise<Provider | null> {
  const { data } = await adminClient()
    .from("providers")
    .select("*")
    .eq("id", id)
    .maybeSingle<ProviderRow>();
  return data ? mapRow(data) : null;
}

export function providerIsVisible(provider: Provider, tenantId: string | null): boolean {
  if (provider.status === "available") return true;
  if (provider.status !== "beta") return false;
  if (provider.enabledFor.length === 0) return true;
  return tenantId ? provider.enabledFor.includes(tenantId) : false;
}

/** A provider the client can act on: visible and offering at least one path. */
export function providerIsActionable(provider: Provider, tenantId: string | null): boolean {
  return (
    providerIsVisible(provider, tenantId) &&
    (provider.authMethods.includes("oauth") || Boolean(provider.manualFields?.length))
  );
}

/**
 * The capability router. A module asks who can do this for the tenant; it never
 * names a provider. A row that exists but is not usable is not an error.
 */
export async function canUse(tenantId: string, capability: string): Promise<Provider | null> {
  const providers = await listProviders();
  return (
    providers.find(
      (provider) =>
        provider.capabilities.includes(capability) && providerIsVisible(provider, tenantId),
    ) ?? null
  );
}

export async function setProviderStatus(
  id: string,
  status: ProviderStatus,
  options: { enabledFor?: string[]; statusMessage?: string | null } = {},
): Promise<Provider | null> {
  const { data, error } = await adminClient()
    .from("providers")
    .update({
      status,
      status_message: options.statusMessage ?? null,
      ...(options.enabledFor ? { enabled_for: options.enabledFor } : {}),
    })
    .eq("id", id)
    .select("*")
    .maybeSingle<ProviderRow>();
  if (error) {
    throw new AppError("CRM_VALIDATION_FAILED", { detail: { reason: error.message } });
  }
  return data ? mapRow(data) : null;
}

export async function addProvider(input: {
  id: string;
  name: string;
  category: string;
  authMethods: AuthMethod[];
  capabilities: string[];
  status: ProviderStatus;
  statusMessage: string | null;
}): Promise<Provider> {
  const { data, error } = await adminClient()
    .from("providers")
    .insert({
      id: input.id,
      name: input.name,
      category: input.category,
      auth_methods: input.authMethods,
      capabilities: input.capabilities,
      status: input.status,
      status_message: input.statusMessage,
    })
    .select("*")
    .single<ProviderRow>();
  if (error || !data) {
    throw new AppError("CRM_VALIDATION_FAILED", { detail: { reason: error?.message } });
  }
  return mapRow(data);
}

export async function deleteProvider(id: string): Promise<void> {
  const { error } = await adminClient().from("providers").delete().eq("id", id);
  if (error) {
    throw new AppError("CRM_VALIDATION_FAILED", { detail: { reason: error.message } });
  }
}
