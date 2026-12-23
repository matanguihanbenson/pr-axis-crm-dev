import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import { logHealthEvent } from "@/lib/errors/log";
import { WEBHOOK_EVENTS } from "@/lib/webhooks";

const SENT_EVENTS = new Set<string>(WEBHOOK_EVENTS);

/**
 * Queue this event for every active endpoint of the business that picked it.
 * This never throws: a webhook problem must not fail the action that caused it.
 */
export async function emitWebhookEvent(
  admin: SupabaseClient,
  input: {
    tenantId: string;
    event: string;
    recordId: string | null;
    /** The activity row that caused this event, so a repeat is not a duplicate. */
    occurrenceId?: string | null;
    data: Record<string, unknown>;
  },
): Promise<void> {
  if (!SENT_EVENTS.has(input.event)) return;
  try {
    const payload = {
      event: input.event,
      business_id: input.tenantId,
      record_id: input.recordId,
      sent_at: new Date().toISOString(),
      data: input.data,
    };
    const { error } = await admin.rpc("enqueue_tenant_webhook_event", {
      p_tenant: input.tenantId,
      p_event: input.event,
      p_record: input.recordId,
      p_occurrence: input.occurrenceId ?? null,
      p_payload: payload,
    });
    if (error) throw error;
  } catch {
    await logHealthEvent(
      admin,
      new AppError("CRM_DATA_FAILED", {
        detail: { stage: "webhook-enqueue", event: input.event, reason: "enqueue_failed" },
        module: "integrations",
      }),
      { tenantId: input.tenantId, module: "integrations" },
    ).catch(() => undefined);
  }
}
