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
import { readModuleConfig, writeModuleConfig } from "./module-config";

/**
 * Quote templates live in the existing per-tenant module config: the same
 * `tenant_modules.config` row that belongs to the Quotes' module. One row
 * holds them, so no new table is needed, and the settings stay tenant scoped.
 */
const CONFIG_KEY = "quoteTemplates";

export async function listQuoteTemplates(
  client: SupabaseClient,
  tenantId: string,
): Promise<Result<QuoteTemplate[]>> {
  const config = await readModuleConfig(client, tenantId);
  if (!config.ok) return config;
  return { ok: true, data: parseQuoteTemplates(config.data[CONFIG_KEY]) };
}

async function writeTemplates(
  admin: SupabaseClient,
  tenantId: string,
  templates: QuoteTemplate[],
): Promise<Result<QuoteTemplate[]>> {
  const written = await writeModuleConfig(admin, tenantId, CONFIG_KEY, templates);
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
