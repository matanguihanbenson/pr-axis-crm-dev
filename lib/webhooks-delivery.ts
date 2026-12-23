import "server-only";

import { createHmac, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { recordActivity } from "@/lib/db/activity";
import { logHealthEvent } from "@/lib/errors/log";
import { AppError } from "@/lib/errors";
import { decryptCredential, encryptCredential } from "@/lib/utils/crypto";
import {
  WEBHOOK_MAX_ATTEMPTS,
  WEBHOOK_SIGNATURE_HEADER,
  WEBHOOK_TIMEOUT_MS,
  type WebhookEvent,
} from "@/lib/webhooks";

export function newWebhookSecret(): string {
  return randomBytes(24).toString("hex");
}

export function sealWebhookSecret(secret: string): string {
  return encryptCredential(secret);
}

export function openWebhookSecret(sealed: string): string | null {
  try {
    return decryptCredential(sealed);
  } catch {
    return null;
  }
}

export function signWebhookBody(secret: string, body: string): string {
  return createHmac("sha256", secret).update(body, "utf8").digest("hex");
}

type ClaimedDelivery = {
  delivery_id: string;
  tenant_id: string;
  endpoint_id: string;
  endpoint_name: string;
  url: string;
  secret: string;
  event: string;
  payload: Record<string, unknown>;
  attempts: number;
};

function retrySeconds(attempts: number): number {
  const steps = [60, 300, 900, 3600];
  return steps[Math.min(attempts, steps.length - 1)] ?? 3600;
}

async function postOnce(
  delivery: ClaimedDelivery,
  secret: string,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const body = JSON.stringify(delivery.payload);
  try {
    const response = await fetch(delivery.url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        [WEBHOOK_SIGNATURE_HEADER]: signWebhookBody(secret, body),
        "user-agent": "pr-axis-webhooks/1",
      },
      body,
      signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
      redirect: "error",
    });
    if (!response.ok) {
      return { ok: false, reason: `The receiver answered ${response.status}.` };
    }
    return { ok: true };
  } catch (cause) {
    const name = cause instanceof Error ? cause.name : "";
    if (name === "TimeoutError" || name === "AbortError") {
      return { ok: false, reason: "The receiver did not answer within ten seconds." };
    }
    return { ok: false, reason: "The address could not be reached." };
  }
}

async function recordFinalFailure(
  admin: SupabaseClient,
  delivery: ClaimedDelivery,
  reason: string,
): Promise<void> {
  await recordActivity({
    tenantId: delivery.tenant_id,
    actor: { userId: null, name: "Webhooks" },
    action: "webhook.failed",
    targetType: "webhook",
    targetLabel: delivery.endpoint_name,
    reason,
  });
}

/** Send up to `limit` due events. The claim marks each row before the send. */
export async function deliverDueWebhooks(
  admin: SupabaseClient,
  limit = 20,
): Promise<{ sent: number; failed: number; skipped: number }> {
  const claimed = await admin.rpc("claim_tenant_webhook_deliveries", { p_limit: limit });
  if (claimed.error) {
    await logHealthEvent(
      admin,
      new AppError("CRM_DATA_FAILED", {
        detail: { stage: "webhook-claim", reason: "claim_failed" },
        module: "integrations",
      }),
      { module: "integrations" },
    ).catch(() => undefined);
    return { sent: 0, failed: 0, skipped: 0 };
  }

  const rows = (claimed.data ?? []) as ClaimedDelivery[];
  let sent = 0;
  let failed = 0;
  let skipped = 0;

  for (const delivery of rows) {
    const secret = openWebhookSecret(delivery.secret);
    if (!secret) {
      skipped += 1;
      await admin.rpc("finish_tenant_webhook_delivery", {
        p_delivery: delivery.delivery_id,
        p_ok: false,
        p_error: "The endpoint secret could not be read. Save a new secret.",
        p_retry_seconds: 3600,
      });
      continue;
    }

    const result = await postOnce(delivery, secret);
    if (result.ok) {
      sent += 1;
      await admin.rpc("finish_tenant_webhook_delivery", {
        p_delivery: delivery.delivery_id,
        p_ok: true,
      });
      continue;
    }

    failed += 1;
    await admin.rpc("finish_tenant_webhook_delivery", {
      p_delivery: delivery.delivery_id,
      p_ok: false,
      p_error: result.reason,
      p_retry_seconds: retrySeconds(delivery.attempts),
    });
    if (delivery.attempts + 1 >= WEBHOOK_MAX_ATTEMPTS) {
      await recordFinalFailure(admin, delivery, result.reason);
    }
  }

  return { sent, failed, skipped };
}

/** One event to one endpoint, so the owner can see the result at once. */
export async function sendWebhookTest(
  admin: SupabaseClient,
  input: { tenantId: string; endpointId: string; name: string; url: string; secret: string },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const payload = {
    event: "webhook.test",
    business_id: input.tenantId,
    record_id: input.endpointId,
    sent_at: new Date().toISOString(),
    data: { name: input.name, message: "This is a test event from pr-axis." },
  };
  const delivery: ClaimedDelivery = {
    delivery_id: input.endpointId,
    tenant_id: input.tenantId,
    endpoint_id: input.endpointId,
    endpoint_name: input.name,
    url: input.url,
    secret: input.secret,
    event: "webhook.test",
    payload,
    attempts: 0,
  };
  const result = await postOnce(delivery, input.secret);
  if (result.ok) return { ok: true };

  await admin
    .from("tenant_webhook_endpoints")
    .update({ last_failure_reason: result.reason })
    .eq("tenant_id", input.tenantId)
    .eq("id", input.endpointId);
  return { ok: false, error: result.reason };
}

export type { WebhookEvent };
