import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import {
  QUOTE_TEMPLATE_LIMITS,
  parseQuoteTemplates,
  type QuoteTemplate,
  type QuoteTemplateLine,
} from "@/lib/quote-templates";
import { query, type Result } from "./result";

/**
 * Quote templates live in the existing per-tenant module config: the same
 * `tenant_modules.config` row that belongs to the Quotes' module. One row
 * holds them, so no new table is needed, and the settings stay tenant scoped.
 */
const MODULE_ID = "core_crm";
const CONFIG_KEY = "quoteTemplates";

async function readConfig(
  client: SupabaseClient,
  tenantId: string,
): Promise<Result<Record<string, unknown>>> {
  const row = await query<{ config: unknown } | null>(() =>
    client
      .from("tenant_modules")
      .select("config")
      .eq("tenant_id", tenantId)
      .eq("module_id", MODULE_ID)
      .maybeSingle<{ config: unknown }>(),
  );
  if (!row.ok) return row;
  const config = row.data?.config;
  return {
    ok: true,
    data: config && typeof config === "object" ? (config as Record<string, unknown>) : {},
  };
}

export async function listQuoteTemplates(
  client: SupabaseClient,
  tenantId: string,
): Promise<Result<QuoteTemplate[]>> {
  const config = await readConfig(client, tenantId);
  if (!config.ok) return config;
  return { ok: true, data: parseQuoteTemplates(config.data[CONFIG_KEY]) };
}

async function writeTemplates(
  admin: SupabaseClient,
  tenantId: string,
  templates: QuoteTemplate[],
): Promise<Result<QuoteTemplate[]>> {
  const config = await readConfig(admin, tenantId);
  if (!config.ok) return config;

  const next = { ...config.data, [CONFIG_KEY]: templates };
  const written = await query<null>(async () => {
    const { data, error } = await admin
      .from("tenant_modules")
      .update({ config: next })
      .eq("tenant_id", tenantId)
      .eq("module_id", MODULE_ID)
      .select("module_id");
    if (error) return { data: null, error };
    return { data: (data?.length ?? 0) === 1 ? null : null, error: null };
  });
  if (!written.ok) return written;
  return { ok: true, data: templates };
}

/** One quote's line items become one named template. */
export async function addQuoteTemplate(
  admin: SupabaseClient,
  tenantId: string,
  input: { name: string; lines: QuoteTemplateLine[] },
): Promise<Result<QuoteTemplate[]>> {
  if (input.lines.length === 0) {
    return { ok: false, error: new AppError("CRM_VALIDATION_FAILED", { detail: { reason: "no_lines" } }) };
  }
  const current = await listQuoteTemplates(admin, tenantId);
  if (!current.ok) return current;
  if (current.data.length >= QUOTE_TEMPLATE_LIMITS.maxTemplates) {
    return { ok: false, error: new AppError("CRM_VALIDATION_FAILED", { detail: { reason: "full" } }) };
  }
  const template: QuoteTemplate = {
    id: crypto.randomUUID(),
    name: input.name.trim(),
    lines: input.lines.slice(0, QUOTE_TEMPLATE_LIMITS.maxLines),
    createdAt: new Date().toISOString(),
  };
  return writeTemplates(admin, tenantId, [...current.data, template]);
}

export async function removeQuoteTemplate(
  admin: SupabaseClient,
  tenantId: string,
  templateId: string,
): Promise<Result<QuoteTemplate[]>> {
  const current = await listQuoteTemplates(admin, tenantId);
  if (!current.ok) return current;
  const kept = current.data.filter((template) => template.id !== templateId);
  if (kept.length === current.data.length) {
    return {
      ok: false,
      error: new AppError("CRM_VALIDATION_FAILED", { detail: { reason: "not_found" } }),
    };
  }
  return writeTemplates(admin, tenantId, kept);
}
