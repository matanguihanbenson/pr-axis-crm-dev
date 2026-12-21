import "server-only";

import { AppError, databaseErrorDetail, toAppError } from "@/lib/errors";
import { cachedSettings, forgetCachedSettings } from "@/lib/cache/settings";
import type {
  ModuleBilling,
  ModuleEntitlement,
  ModuleProduct,
  ModulePurchaseRow,
} from "@/lib/payments/module-store";

export type {
  ModuleBilling,
  ModuleEntitlement,
  ModuleProduct,
  ModulePurchaseRow,
} from "@/lib/payments/module-store";
import { getAdminSupabase } from "@/lib/supabase/admin";
import type { Result } from "./result";

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function textOrNull(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

function positiveOrNull(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function parseProduct(raw: unknown): ModuleProduct {
  const row = record(raw);
  return {
    code: String(row.code ?? ""),
    name: String(row.name ?? ""),
    description: String(row.description ?? ""),
    priceOnceCents: positiveOrNull(row.price_once_cents),
    priceMonthlyCents: positiveOrNull(row.price_monthly_cents),
    neverOneTime: row.never_one_time === true,
    active: row.active === true,
  };
}

function parseEntitlement(raw: unknown): ModuleEntitlement {
  const row = record(raw);
  return {
    id: String(row.id ?? ""),
    tenantId: String(row.tenant_id ?? ""),
    moduleCode: String(row.module_code ?? ""),
    billing: row.billing === "month" ? "month" : "once",
    amountCents: Number(row.amount_cents ?? 0),
    currency: String(row.currency ?? "USD"),
    paidAt: String(row.paid_at ?? ""),
    paymentOrderId: textOrNull(row.payment_order_id),
  };
}

const MODULE_PRODUCTS_KEY = "module-products";

/**
 * Product catalog. Rows are platform settings, so every read uses the service
 * role and only the server returns prices to a screen. Held for
 * SETTINGS_CACHE_TTL_MS, like the other platform price rows.
 */
export async function readModuleProducts(): Promise<Result<ModuleProduct[]>> {
  const products = await cachedSettings(MODULE_PRODUCTS_KEY, readModuleProductsFromStore);
  if (!products.ok) forgetCachedSettings(MODULE_PRODUCTS_KEY);
  return products;
}

async function readModuleProductsFromStore(): Promise<Result<ModuleProduct[]>> {
  try {
    const admin = getAdminSupabase();
    if (!admin) return { ok: false, error: new AppError("CRM_CONFIG_MISSING") };
    // Service role read of the platform module product catalog; prices never come from the browser.
    const { data, error } = await admin
      .from("module_products")
      .select("code, name, description, price_once_cents, price_monthly_cents, never_one_time, active")
      .order("sort_order", { ascending: true })
      .order("code", { ascending: true });
    if (error) {
      return { ok: false, error: new AppError("CRM_DATA_FAILED", { detail: databaseErrorDetail(error) }) };
    }
    return { ok: true, data: (data ?? []).map(parseProduct) };
  } catch (cause) {
    return { ok: false, error: toAppError(cause, "CRM_DATA_FAILED") };
  }
}

export async function readModuleProduct(code: string): Promise<Result<ModuleProduct | null>> {
  try {
    const admin = getAdminSupabase();
    if (!admin) return { ok: false, error: new AppError("CRM_CONFIG_MISSING") };
    // Service role read of one platform module product row so the price is never trusted from the browser.
    const { data, error } = await admin
      .from("module_products")
      .select("code, name, description, price_once_cents, price_monthly_cents, never_one_time, active")
      .eq("code", code)
      .maybeSingle<Record<string, unknown>>();
    if (error) {
      return { ok: false, error: new AppError("CRM_DATA_FAILED", { detail: databaseErrorDetail(error) }) };
    }
    return { ok: true, data: data ? parseProduct(data) : null };
  } catch (cause) {
    return { ok: false, error: toAppError(cause, "CRM_DATA_FAILED") };
  }
}

export async function readModuleEntitlements(
  tenantId: string,
): Promise<Result<ModuleEntitlement[]>> {
  try {
    const admin = getAdminSupabase();
    if (!admin) return { ok: false, error: new AppError("CRM_CONFIG_MISSING") };
    // Service role read of this account's module entitlements, filtered to the signed-in tenant.
    const { data, error } = await admin
      .from("module_entitlements")
      .select("id, tenant_id, module_code, billing, amount_cents, currency, paid_at, payment_order_id")
      .eq("tenant_id", tenantId)
      .order("paid_at", { ascending: true });
    if (error) {
      return { ok: false, error: new AppError("CRM_DATA_FAILED", { detail: databaseErrorDetail(error) }) };
    }
    return { ok: true, data: (data ?? []).map(parseEntitlement) };
  } catch (cause) {
    return { ok: false, error: toAppError(cause, "CRM_DATA_FAILED") };
  }
}

/** True only when this account holds an entitlement row for the module code. */
export async function hasModule(tenantId: string, code: string): Promise<boolean> {
  try {
    const admin = getAdminSupabase();
    if (!admin) return false;
    // Service role read of one account entitlement row; a failed read fails closed.
    const { data, error } = await admin
      .from("module_entitlements")
      .select("id")
      .eq("tenant_id", tenantId)
      .eq("module_code", code)
      .maybeSingle<{ id: string }>();
    if (error || !data) return false;
    return true;
  } catch {
    return false;
  }
}

/** Admin System -> Payments list: business name, module, date and money only. */
export async function listModulePurchases(): Promise<Result<ModulePurchaseRow[]>> {
  try {
    const admin = getAdminSupabase();
    if (!admin) return { ok: false, error: new AppError("CRM_CONFIG_MISSING") };

    // Service role read for the praxis admin admin screen module purchases list; no contacts or messages are read.
    const { data, error } = await admin
      .from("module_entitlements")
      .select("id, tenant_id, module_code, billing, amount_cents, currency, paid_at, tenants (business_name)")
      .order("paid_at", { ascending: false });
    if (error) {
      return { ok: false, error: new AppError("CRM_DATA_FAILED", { detail: databaseErrorDetail(error) }) };
    }
    // Service role read of the platform product names for the admin purchases list.
    const products = await admin.from("module_products").select("code, name");
    if (products.error) {
      return { ok: false, error: new AppError("CRM_DATA_FAILED", { detail: databaseErrorDetail(products.error) }) };
    }
    const names = new Map(
      (products.data ?? []).map((row) => [String(record(row).code ?? ""), String(record(row).name ?? "")]),
    );
    return {
      ok: true,
      data: (data ?? []).map((raw) => {
        const row = record(raw);
        const tenant = record(row.tenants);
        const moduleCode = String(row.module_code ?? "");
        return {
          tenantId: String(row.tenant_id ?? ""),
          businessName: String(tenant.business_name ?? ""),
          moduleCode,
          moduleName: names.get(moduleCode) ?? moduleCode,
          billing: (row.billing === "month" ? "month" : "once") as ModuleBilling,
          amountCents: Number(row.amount_cents ?? 0),
          currency: String(row.currency ?? "USD"),
          paidAt: String(row.paid_at ?? ""),
        };
      }),
    };
  } catch (cause) {
    return { ok: false, error: toAppError(cause, "CRM_DATA_FAILED") };
  }
}

