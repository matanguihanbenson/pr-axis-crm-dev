import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import { WEBHOOK_EVENTS, type WebhookEvent } from "@/lib/webhooks";
import { openWebhookSecret, sealWebhookSecret } from "@/lib/webhooks-delivery";
import { query, type Result } from "./result";

export type TenantWebhookEndpoint = {
  id: string;
  name: string;
  url: string;
  events: WebhookEvent[];
  active: boolean;
  lastSentAt: string | null;
  lastFailureReason: string | null;
};

type EndpointRow = {
  id: string;
  name: string;
  url: string;
  events: string[] | null;
  is_active: boolean;
  last_sent_at: string | null;
  last_failure_reason: string | null;
};

const ENDPOINT_SELECT = "id, name, url, events, is_active, last_sent_at, last_failure_reason";

function isEvent(value: string): value is WebhookEvent {
  return (WEBHOOK_EVENTS as readonly string[]).includes(value);
}

function mapEndpoint(row: EndpointRow): TenantWebhookEndpoint {
  return {
    id: row.id,
    name: row.name,
    url: row.url,
    events: (row.events ?? []).filter(isEvent),
    active: row.is_active,
    lastSentAt: row.last_sent_at,
    lastFailureReason: row.last_failure_reason,
  };
}

/** The endpoint rows for one business. The secret never leaves the server. */
export async function listTenantWebhookEndpoints(
  admin: SupabaseClient,
  tenantId: string,
): Promise<Result<TenantWebhookEndpoint[]>> {
  const rows = await query<EndpointRow[]>(() =>
    admin
      .from("tenant_webhook_endpoints")
      .select(ENDPOINT_SELECT)
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: true }),
  );
  if (!rows.ok) return rows;
  return { ok: true, data: rows.data.map(mapEndpoint) };
}

export async function createTenantWebhookEndpoint(
  admin: SupabaseClient,
  tenantId: string,
  userId: string | null,
  input: { name: string; url: string; secret: string; events: WebhookEvent[] },
): Promise<Result<{ id: string }>> {
  const made = await query<{ id: string } | null>(() =>
    admin
      .from("tenant_webhook_endpoints")
      .insert({
        tenant_id: tenantId,
        name: input.name,
        url: input.url,
        secret: sealWebhookSecret(input.secret),
        events: input.events,
        created_by: userId,
      })
      .select("id")
      .maybeSingle<{ id: string }>(),
  );
  if (!made.ok) return made;
  if (!made.data) return { ok: false, error: new AppError("CRM_DATA_FAILED") };
  return { ok: true, data: made.data };
}

async function findEndpoint(
  admin: SupabaseClient,
  tenantId: string,
  endpointId: string,
): Promise<Result<(EndpointRow & { secret: string }) | null>> {
  return query<(EndpointRow & { secret: string }) | null>(() =>
    admin
      .from("tenant_webhook_endpoints")
      .select(`${ENDPOINT_SELECT}, secret`)
      .eq("tenant_id", tenantId)
      .eq("id", endpointId)
      .maybeSingle<EndpointRow & { secret: string }>(),
  );
}

export async function setTenantWebhookEndpointActive(
  admin: SupabaseClient,
  tenantId: string,
  endpointId: string,
  active: boolean,
): Promise<Result<TenantWebhookEndpoint>> {
  const changed = await query<EndpointRow | null>(() =>
    admin
      .from("tenant_webhook_endpoints")
      .update({ is_active: active })
      .eq("tenant_id", tenantId)
      .eq("id", endpointId)
      .select(ENDPOINT_SELECT)
      .maybeSingle<EndpointRow>(),
  );
  if (!changed.ok) return changed;
  if (!changed.data) return { ok: false, error: new AppError("CRM_DATA_FAILED") };
  return { ok: true, data: mapEndpoint(changed.data) };
}

export async function removeTenantWebhookEndpoint(
  admin: SupabaseClient,
  tenantId: string,
  endpointId: string,
): Promise<Result<null>> {
  const removed = await query<{ id: string }[]>(() =>
    admin
      .from("tenant_webhook_endpoints")
      .delete()
      .eq("tenant_id", tenantId)
      .eq("id", endpointId)
      .select("id"),
  );
  if (!removed.ok) return removed;
  if (removed.data.length === 0) return { ok: false, error: new AppError("CRM_DATA_FAILED") };
  return { ok: true, data: null };
}

/** The endpoint and its opened secret, for the owner's test press only. */
export async function readTenantWebhookEndpointForTest(
  admin: SupabaseClient,
  tenantId: string,
  endpointId: string,
): Promise<Result<{ name: string; url: string; secret: string }>> {
  const found = await findEndpoint(admin, tenantId, endpointId);
  if (!found.ok) return found;
  if (!found.data) return { ok: false, error: new AppError("CRM_DATA_FAILED") };
  const secret = openWebhookSecret(found.data.secret);
  if (!secret) {
    return {
      ok: false,
      error: new AppError("CRM_DATA_FAILED", {
        detail: { reason: "The endpoint secret could not be read." },
      }),
    };
  }
  return { ok: true, data: { name: found.data.name, url: found.data.url, secret } };
}
