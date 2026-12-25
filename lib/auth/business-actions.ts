"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { getClientSession } from "@/lib/auth/session";
import { businessLimitSentence, type BusinessFieldErrors } from "@/lib/business-words";
import { addBusinessSlot, createBusinessForOwner, readBusinessAddState } from "@/lib/db/businesses";
import { readPlanLimitState } from "@/lib/db/limits";
import { nextPlan } from "@/lib/limits";
import { PLAN_LABEL } from "@/lib/plans";
import type { TenantPlan } from "@/lib/db/types";
import { AppError, toAppError } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";

export type AddBusinessField = "businessName" | "addressName" | "slot" | "form";

export type AddBusinessActionResult = {
  error: string | null;
  fields: BusinessFieldErrors & { slot?: string };
  field?: AddBusinessField;
  needsSlot?: boolean;
  limit?: number;
  slotPriceCents?: number;
  slotMonthlyCents?: number;
  business?: {
    tenantId: string;
    businessName: string;
    slug: string;
    usedSlot: boolean;
  };
};

export type AddBusinessSlotResult = {
  error: string | null;
  slot?: { id: string; priceCents: number; monthlyCents: number };
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function fieldFailure(error: AppError): AddBusinessActionResult | null {
  if (error.code !== "CRM_VALIDATION_FAILED") return null;

  const listed = error.detail.fields;
  if (listed && typeof listed === "object" && !Array.isArray(listed)) {
    const fields = listed as BusinessFieldErrors;
    const field = fields.businessName
      ? "businessName"
      : fields.addressName
        ? "addressName"
        : "form";
    const message =
      fields[field === "form" ? "businessName" : field] ??
      "Please check the highlighted field and try again.";
    return { error: message, fields, field };
  }

  const field = error.detail.field;
  const reason = error.detail.reason;
  if (
    (field === "businessName" || field === "addressName") &&
    typeof reason === "string" &&
    reason.trim()
  ) {
    return { error: reason, fields: { [field]: reason }, field };
  }
  return null;
}

export async function addBusinessAction(input: {
  businessName?: unknown;
  addressName?: unknown;
}): Promise<AddBusinessActionResult> {
  let tenantId: string | null = null;
  try {
    const session = await getClientSession();
    if (!session.ok) throw session.error;
    tenantId = session.data.tenant.id;
    if (session.data.role !== "client_admin") {
      throw new AppError("CRM_UNAUTHORIZED", {
        detail: { reason: "Only the owner can add a business" },
      });
    }

    const supabase = await getServerSupabase();
    if (!supabase) throw new AppError("CRM_CONFIG_MISSING");
    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const result = await createBusinessForOwner(supabase, admin, input ?? {});
    if (!result.ok) {
      const fieldError = fieldFailure(result.error);
      if (fieldError) return fieldError;

      if (result.error.code === "CRM_BUSINESS_LIMIT_REACHED") {
        const state = await readBusinessAddState(supabase);
        if (state.ok) {
          const limits = await readPlanLimitState(admin, tenantId);
          const plans = limits.ok ? limits.data.plans : null;
          // The allowance comes from the best plan the caller owns, not the plan
          // of the business they are standing in, so the sentence names that plan.
          const plan: TenantPlan | null = plans
            ? state.data.limitPlan in plans
              ? (state.data.limitPlan as TenantPlan)
              : limits.ok
                ? limits.data.plan
                : null
            : null;
          const next = plan ? nextPlan(plan) : null;
          const nextLimit = plans && next ? plans[next].limits.businesses : null;
          const sentence = businessLimitSentence(
            state.data.limit,
            state.data.slotPriceCents,
            state.data.slotMonthlyCents,
            plan
              ? {
                  label: PLAN_LABEL[plan],
                  nextLabel: next ? PLAN_LABEL[next] : null,
                  nextLimit: typeof nextLimit === "number" ? nextLimit : null,
                }
              : undefined,
          );
          return {
            error: sentence,
            fields: { slot: sentence },
            field: "slot",
            needsSlot: true,
            limit: state.data.limit,
            slotPriceCents: state.data.slotPriceCents,
            slotMonthlyCents: state.data.slotMonthlyCents,
          };
        }
      }
      throw result.error;
    }

    revalidatePath("/", "layout");
    return {
      error: null,
      fields: {},
      business: {
        tenantId: result.data.tenantId,
        businessName: result.data.businessName,
        slug: result.data.slug,
        usedSlot: result.data.usedSlot,
      },
    };
  } catch (cause) {
    const error = toAppError(cause, "CRM_BUSINESS_ADD_FAILED");
    return {
      error: await failAction(
        error,
        { tenantId, module: "businesses" },
        "The business was not added. Nothing changed. Check the fields and try again.",
      ),
      fields: {},
      field: "form",
    };
  }
}

export async function addBusinessSlotAction(
  requestKey?: string,
): Promise<AddBusinessSlotResult> {
  let tenantId: string | null = null;
  try {
    const session = await getClientSession();
    if (!session.ok) throw session.error;
    tenantId = session.data.tenant.id;
    if (session.data.role !== "client_admin") {
      throw new AppError("CRM_UNAUTHORIZED", {
        detail: { reason: "Only the owner can add a slot" },
      });
    }

    const supabase = await getServerSupabase();
    if (!supabase) throw new AppError("CRM_CONFIG_MISSING");

    const key = typeof requestKey === "string" && UUID.test(requestKey) ? requestKey : randomUUID();
    const result = await addBusinessSlot(supabase, key);
    if (!result.ok) throw result.error;

    return {
      error: null,
      slot: {
        id: result.data.id,
        priceCents: result.data.priceCents,
        monthlyCents: result.data.monthlyCents,
      },
    };
  } catch (cause) {
    const error = toAppError(cause, "CRM_BUSINESS_SLOT_FAILED");
    return {
      error: await failAction(
        error,
        { tenantId, module: "businesses" },
        "The slot was not added. Nothing changed. Try again.",
      ),
    };
  }
}
