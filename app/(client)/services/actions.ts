"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import {
  SERVICE_NAME_TAKEN,
  SERVICE_NOT_FOUND,
  createService,
  parsePriceToCents,
  updateService,
} from "@/lib/db/services";
import { AppError, userMessage } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import { guardAction } from "@/lib/http/action-guard";
import { getServerSupabase } from "@/lib/supabase/server";

const NOT_SAVED =
  "The service was not saved. Reload the page and try again. If it keeps happening, contact pr-axis.";

const BAD_PRICE = "Type a price like 25.00. Use 0 for a free service.";

export type ServiceActionResult = { error: string | null; id?: string };

async function context() {
  const session = await getClientSession();
  if (!session.ok) throw session.error;
  await requireFeatureEnabled(session.data.tenant.id, "core_crm", "services");
  if (!can(session.data.role, "settings.write")) {
    throw new AppError("CRM_UNAUTHORIZED", { detail: { reason: "Role cannot change services" } });
  }
  const supabase = await getServerSupabase();
  if (!supabase) throw new AppError("CRM_CONFIG_MISSING");
  return { session: session.data, supabase };
}

async function caught(cause: unknown, fallback: string, tenantId?: string): Promise<string> {
  if (!(cause instanceof AppError)) throw cause;
  await failAction(cause, { tenantId, module: "services" });
  return cause.code === "CRM_UNAUTHORIZED" || cause.code === "CRM_VALIDATION_FAILED"
    ? userMessage(cause.code, fallback)
    : fallback;
}

const serviceSchema = z.object({
  name: z.string().trim().min(1).max(120),
  price: z.string().trim().min(1).max(20),
  lengthMinutes: z.coerce.number().int().min(1).max(1440),
  description: z.string().trim().max(200).nullable().default(null),
  offered: z.boolean(),
});

export async function createServiceAction(input: unknown): Promise<ServiceActionResult> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    const parsed = serviceSchema.safeParse(input);
    if (!parsed.success) {
      return {
        error: await failAction(
          new AppError("CRM_VALIDATION_FAILED", { detail: { issues: parsed.error.issues } }),
          { tenantId, module: "services" },
        ),
      };
    }

    const priceCents = parsePriceToCents(parsed.data.price);
    if (priceCents === null) return { error: BAD_PRICE };

    const guarded = await guardAction(
      {
        scope: "service",
        key: session.userId,
        limit: 60,
        windowMs: 60_000,
        maxBytes: 4 * 1024,
        payload: parsed.data,
        timeoutMs: 15_000,
      },
      () =>
        createService(supabase, tenantId!, {
          name: parsed.data.name,
          priceCents,
          lengthMinutes: parsed.data.lengthMinutes,
          description: parsed.data.description,
          offered: parsed.data.offered,
        }),
    );
    if (!guarded.ok) return { error: await caught(new AppError("CRM_RATE_LIMITED"), NOT_SAVED, tenantId) };
    const result = guarded.value;
    if (!result.ok) return { error: await caught(result.error, NOT_SAVED, tenantId) };
    if (!result.data.saved) {
      return { error: result.data.reason === "duplicate" ? SERVICE_NAME_TAKEN : NOT_SAVED };
    }

    revalidatePath("/services");
    return { error: null, id: result.data.id };
  } catch (cause) {
    return { error: await caught(cause, NOT_SAVED, tenantId) };
  }
}

export async function updateServiceAction(
  serviceId: string,
  input: unknown,
): Promise<ServiceActionResult> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(serviceId).success) return { error: SERVICE_NOT_FOUND };

    const parsed = serviceSchema.safeParse(input);
    if (!parsed.success) {
      return {
        error: await failAction(
          new AppError("CRM_VALIDATION_FAILED", { detail: { issues: parsed.error.issues } }),
          { tenantId, module: "services" },
        ),
      };
    }

    const priceCents = parsePriceToCents(parsed.data.price);
    if (priceCents === null) return { error: BAD_PRICE };

    const result = await updateService(supabase, tenantId, serviceId, {
      name: parsed.data.name,
      priceCents,
      lengthMinutes: parsed.data.lengthMinutes,
      description: parsed.data.description,
      offered: parsed.data.offered,
    });
    if (!result.ok) return { error: await caught(result.error, NOT_SAVED, tenantId) };
    if (!result.data.saved) {
      return {
        error: result.data.reason === "duplicate" ? SERVICE_NAME_TAKEN : SERVICE_NOT_FOUND,
      };
    }

    revalidatePath("/services");
    return { error: null, id: result.data.id };
  } catch (cause) {
    return { error: await caught(cause, NOT_SAVED, tenantId) };
  }
}
