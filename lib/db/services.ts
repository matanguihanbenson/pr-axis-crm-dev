import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { query, type Result } from "./result";

/**
 * Services live in tenants.services as a JSON array of names. The column is
 * jsonb because the onboarding form writes it before the tenant has any
 * module tables, so the shape is kept to plain strings here.
 */
export function parseServices(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is string => typeof entry === "string" && entry.trim() !== "");
}

async function readServices(
  client: SupabaseClient,
  tenantId: string,
): Promise<Result<string[]>> {
  const row = await query<{ services: unknown } | null>(() =>
    client.from("tenants").select("services").eq("id", tenantId).maybeSingle<{ services: unknown }>(),
  );
  if (!row.ok) return row;
  return { ok: true, data: parseServices(row.data?.services) };
}

export async function addTenantService(
  client: SupabaseClient,
  tenantId: string,
  name: string,
): Promise<Result<string[]>> {
  const current = await readServices(client, tenantId);
  if (!current.ok) return current;

  const trimmed = name.trim();
  if (current.data.some((service) => service.toLowerCase() === trimmed.toLowerCase())) {
    return { ok: true, data: current.data };
  }

  const next = [...current.data, trimmed];
  const saved = await query<null>(async () => {
    const { error } = await client
      .from("tenants")
      .update({ services: next, updated_at: new Date().toISOString() })
      .eq("id", tenantId);
    return { data: null, error };
  });
  if (!saved.ok) return saved;
  return { ok: true, data: next };
}

export async function removeTenantService(
  client: SupabaseClient,
  tenantId: string,
  name: string,
): Promise<Result<string[]>> {
  const current = await readServices(client, tenantId);
  if (!current.ok) return current;

  const next = current.data.filter((service) => service !== name);
  const saved = await query<null>(async () => {
    const { error } = await client
      .from("tenants")
      .update({ services: next, updated_at: new Date().toISOString() })
      .eq("id", tenantId);
    return { data: null, error };
  });
  if (!saved.ok) return saved;
  return { ok: true, data: next };
}
