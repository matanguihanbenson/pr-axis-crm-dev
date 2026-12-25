import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { defaultBookingMeetingMethods } from "@/lib/booking";
import { validateBusinessInput } from "@/lib/business-words";
import { AppError, databaseErrorDetail, toAppError } from "@/lib/errors";
import { planModuleIds } from "@/lib/modules";
import { bookingPageLink } from "@/lib/onboarding";
import { readPlatformSettings, tenantFeatureDefaults } from "./platform-modules";
import type { Result } from "./result";

export type CreatedBusiness = {
  tenantId: string;
  businessName: string;
  slug: string;
  plan: string;
  status: string;
  usedSlot: boolean;
  slotId: string | null;
};

export type BusinessAddState = {
  plan: string;
  /** The best plan among the businesses the caller owns; the allowance comes from it. */
  limitPlan: string;
  limit: number;
  owned: number;
  slots: number;
  emptySlots: number;
  available: number;
  slotPriceCents: number;
  slotMonthlyCents: number;
};

export type BusinessSlot = {
  id: string;
  priceCents: number;
  monthlyCents: number;
};

function mapRpcError(
  error: { message: string; code?: string; details?: string; hint?: string },
  fallback: "CRM_BUSINESS_ADD_FAILED" | "CRM_BUSINESS_SLOT_FAILED",
): AppError {
  const raw = error.message ?? "";
  const detail = databaseErrorDetail(error);

  if (raw.includes("CRM_BUSINESS_LIMIT_REACHED")) {
    return new AppError("CRM_BUSINESS_LIMIT_REACHED", { detail });
  }
  if (raw.includes("CRM_UNAUTHORIZED")) {
    return new AppError("CRM_UNAUTHORIZED", { detail });
  }
  if (raw.includes("CRM_CONFIG_MISSING")) {
    return new AppError("CRM_CONFIG_MISSING", { detail });
  }
  const validation = raw.match(/CRM_VALIDATION_FAILED:([^:\r\n]+):([\s\S]*)/);
  if (validation) {
    return new AppError("CRM_VALIDATION_FAILED", {
      detail: {
        ...detail,
        field: validation[1]?.trim(),
        reason: validation[2]?.trim(),
      },
    });
  }
  return new AppError(fallback, { detail });
}

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function integer(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export async function createBusinessForOwner(
  supabase: SupabaseClient,
  admin: SupabaseClient,
  input: { businessName?: unknown; addressName?: unknown },
): Promise<Result<CreatedBusiness>> {
  const checked = validateBusinessInput(input);
  if (!checked.ok) {
    return {
      ok: false,
      error: new AppError("CRM_VALIDATION_FAILED", { detail: { fields: checked.errors } }),
    };
  }

  const settings = await readPlatformSettings(admin);
  if (!settings.ok) return settings;

  try {
    const { data, error } = await supabase.rpc("create_business", {
      p_business_name: checked.businessName,
      p_address_name: checked.slug,
      p_modules: planModuleIds(),
      p_features: tenantFeatureDefaults(settings.data),
      p_booking_link: bookingPageLink(checked.slug),
      p_meeting_methods: defaultBookingMeetingMethods(),
    });
    if (error) return { ok: false, error: mapRpcError(error, "CRM_BUSINESS_ADD_FAILED") };

    const created = record(data);
    return {
      ok: true,
      data: {
        tenantId: String(created.tenant_id ?? ""),
        businessName: String(created.business_name ?? checked.businessName),
        slug: String(created.slug ?? checked.slug),
        plan: String(created.plan ?? ""),
        status: String(created.status ?? ""),
        usedSlot: created.used_slot === true,
        slotId: typeof created.slot_id === "string" ? created.slot_id : null,
      },
    };
  } catch (cause) {
    return { ok: false, error: toAppError(cause, "CRM_BUSINESS_ADD_FAILED") };
  }
}

export async function readBusinessAddState(
  supabase: SupabaseClient,
): Promise<Result<BusinessAddState>> {
  try {
    const { data, error } = await supabase.rpc("business_add_state");
    if (error) return { ok: false, error: mapRpcError(error, "CRM_BUSINESS_ADD_FAILED") };
    const state = record(data);
    return {
      ok: true,
      data: {
        plan: String(state.plan ?? ""),
        limitPlan: String(state.limit_plan ?? state.plan ?? ""),
        limit: integer(state.limit),
        owned: integer(state.owned),
        slots: integer(state.slots),
        emptySlots: integer(state.empty_slots),
        available: integer(state.available),
        slotPriceCents: integer(state.slot_price_cents),
        slotMonthlyCents: integer(state.slot_monthly_cents),
      },
    };
  } catch (cause) {
    return { ok: false, error: toAppError(cause, "CRM_BUSINESS_ADD_FAILED") };
  }
}

export async function addBusinessSlot(
  supabase: SupabaseClient,
  requestKey: string,
): Promise<Result<BusinessSlot>> {
  try {
    const { data, error } = await supabase.rpc("add_business_slot", {
      p_request_key: requestKey,
    });
    if (error) return { ok: false, error: mapRpcError(error, "CRM_BUSINESS_SLOT_FAILED") };
    const slot = record(data);
    return {
      ok: true,
      data: {
        id: String(slot.id ?? ""),
        priceCents: integer(slot.price_cents),
        monthlyCents: integer(slot.monthly_cents),
      },
    };
  } catch (cause) {
    return { ok: false, error: toAppError(cause, "CRM_BUSINESS_SLOT_FAILED") };
  }
}
