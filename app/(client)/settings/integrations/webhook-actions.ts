"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getClientSession } from "@/lib/auth/session";
import { recordActivity, userActor } from "@/lib/db/activity";
import {
  createTenantWebhookEndpoint,
  readTenantWebhookEndpointForTest,
  removeTenantWebhookEndpoint,
  setTenantWebhookEndpointActive,
} from "@/lib/db/webhooks";
import { AppError } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import { getAdminSupabase } from "@/lib/supabase/admin";
import {
  WEBHOOK,
  WEBHOOK_EVENTS,
  webhookUrlProblem,
  type WebhookEvent,
} from "@/lib/webhooks";
import { sendWebhookTest } from "@/lib/webhooks-delivery";

const endpointSchema = z.object({
  name: z.string().trim().min(1).max(80),
  url: z.string().trim().max(500),
  secret: z.string().trim().min(16).max(200),
  events: z.array(z.enum(WEBHOOK_EVENTS)).min(1).max(WEBHOOK_EVENTS.length),
});

async function owner() {
  const session = await getClientSession();
  if (!session.ok) throw new AppError("CRM_UNAUTHORIZED");
  if (session.data.role !== "client_admin") throw new AppError("CRM_UNAUTHORIZED");
  const admin = getAdminSupabase();
  if (!admin) throw new AppError("CRM_CONFIG_MISSING");
  return { session: session.data, admin };
}

async function caught(error: unknown, tenantId: string, fallback: string): Promise<string> {
  if (!(error instanceof AppError)) throw error;
  await failAction(error, { tenantId, module: "integrations" });
  return fallback;
}

export async function addWebhookEndpointAction(input: {
  name: string;
  url: string;
  secret: string;
  events: string[];
}): Promise<{ error: string | null; id?: string }> {
  let tenantId: string | undefined;
  try {
    const { session, admin } = await owner();
    tenantId = session.tenant.id;

    const parsed = endpointSchema.safeParse(input);
    if (!parsed.success) {
      const field = parsed.error.issues[0]?.path[0];
      if (field === "name") return { error: WEBHOOK.badName };
      if (field === "secret") return { error: WEBHOOK.badSecret };
      if (field === "events") return { error: WEBHOOK.badEvents };
      return { error: WEBHOOK.badUrl };
    }
    const urlProblem = webhookUrlProblem(parsed.data.url);
    if (urlProblem) return { error: urlProblem };

    const result = await createTenantWebhookEndpoint(admin, tenantId, session.userId, {
      name: parsed.data.name,
      url: parsed.data.url,
      secret: parsed.data.secret,
      events: parsed.data.events as WebhookEvent[],
    });
    if (!result.ok) return { error: await caught(result.error, tenantId, WEBHOOK.failed) };

    await recordActivity({
      tenantId,
      actor: userActor(session),
      action: "webhook.created",
      targetType: "webhook",
      targetLabel: parsed.data.name,
    });

    revalidatePath("/settings/integrations");
    return { error: null, id: result.data.id };
  } catch (cause) {
    return { error: await caught(cause, tenantId ?? "", WEBHOOK.failed) };
  }
}

export async function setWebhookEndpointActiveAction(
  endpointId: string,
  active: boolean,
): Promise<{ error: string | null }> {
  let tenantId: string | undefined;
  try {
    const { session, admin } = await owner();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(endpointId).success) return { error: WEBHOOK.notFound };

    const result = await setTenantWebhookEndpointActive(admin, tenantId, endpointId, active);
    if (!result.ok) return { error: await caught(result.error, tenantId, WEBHOOK.toggleFailed) };

    await recordActivity({
      tenantId,
      actor: userActor(session),
      action: active ? "webhook.resumed" : "webhook.paused",
      targetType: "webhook",
      targetLabel: result.data.name,
    });

    revalidatePath("/settings/integrations");
    return { error: null };
  } catch (cause) {
    return { error: await caught(cause, tenantId ?? "", WEBHOOK.toggleFailed) };
  }
}

export async function removeWebhookEndpointAction(
  endpointId: string,
): Promise<{ error: string | null }> {
  let tenantId: string | undefined;
  try {
    const { session, admin } = await owner();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(endpointId).success) return { error: WEBHOOK.notFound };

    const result = await removeTenantWebhookEndpoint(admin, tenantId, endpointId);
    if (!result.ok) return { error: await caught(result.error, tenantId, WEBHOOK.removeFailed) };

    revalidatePath("/settings/integrations");
    return { error: null };
  } catch (cause) {
    return { error: await caught(cause, tenantId ?? "", WEBHOOK.removeFailed) };
  }
}

export async function sendWebhookTestAction(
  endpointId: string,
): Promise<{ error: string | null }> {
  let tenantId: string | undefined;
  try {
    const { session, admin } = await owner();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(endpointId).success) return { error: WEBHOOK.notFound };

    const found = await readTenantWebhookEndpointForTest(admin, tenantId, endpointId);
    if (!found.ok) return { error: await caught(found.error, tenantId, WEBHOOK.notFound) };

    const sent = await sendWebhookTest(admin, {
      tenantId,
      endpointId,
      name: found.data.name,
      url: found.data.url,
      secret: found.data.secret,
    });
    revalidatePath("/settings/integrations");
    if (!sent.ok) return { error: sent.error };
    return { error: null };
  } catch (cause) {
    return { error: await caught(cause, tenantId ?? "", WEBHOOK.notFound) };
  }
}
