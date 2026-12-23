import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import {
  copyEmailTemplateName,
  draftFromTemplate,
  resolveEmailDesign,
  type EmailBlock,
  type EmailTemplateRecord,
  type EmailTemplateSaveInput,
} from "@/lib/email-templates";
import { query, type Result } from "./result";

const COLUMNS =
  "id, tenant_id, name, kind, subject, blocks, page_background, content_background, text_color, accent_color, font, width, created_at, updated_at";

type EmailTemplateRow = {
  id: string;
  tenant_id: string;
  name: string;
  kind: EmailTemplateRecord["kind"];
  subject: string;
  blocks: unknown;
  page_background: string | null;
  content_background: string | null;
  text_color: string | null;
  accent_color: string;
  font: EmailTemplateRecord["font"];
  width: string | null;
  created_at: string;
  updated_at: string;
};

function toRecord(row: EmailTemplateRow): EmailTemplateRecord {
  const design = resolveEmailDesign({
    pageBackground: row.page_background,
    contentBackground: row.content_background,
    textColor: row.text_color,
    accentColor: row.accent_color,
    font: row.font,
    width: row.width,
  });
  return {
    id: row.id,
    tenantId: row.tenant_id,
    name: row.name,
    kind: row.kind,
    subject: row.subject,
    blocks: Array.isArray(row.blocks) ? (row.blocks as EmailBlock[]) : [],
    ...design,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listEmailTemplates(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<Result<EmailTemplateRecord[]>> {
  const result = await query<EmailTemplateRow[]>(
    () =>
      supabase
        .from("email_templates")
        .select(COLUMNS)
        .eq("tenant_id", tenantId)
        .order("updated_at", { ascending: false })
        .limit(50)
        .returns<EmailTemplateRow[]>(),
    "CRM_EMAIL_TEMPLATE_SAVE_FAILED",
  );
  if (!result.ok) return result;
  return { ok: true, data: result.data.map(toRecord) };
}

export async function getEmailTemplate(
  supabase: SupabaseClient,
  tenantId: string,
  id: string,
): Promise<Result<EmailTemplateRecord | null>> {
  const result = await query<EmailTemplateRow | null>(
    () =>
      supabase
        .from("email_templates")
        .select(COLUMNS)
        .eq("id", id)
        .eq("tenant_id", tenantId)
        .maybeSingle<EmailTemplateRow>(),
    "CRM_EMAIL_TEMPLATE_SAVE_FAILED",
  );
  if (!result.ok) return result;
  return { ok: true, data: result.data ? toRecord(result.data) : null };
}

export async function saveEmailTemplate(
  supabase: SupabaseClient,
  tenantId: string,
  input: EmailTemplateSaveInput,
): Promise<Result<EmailTemplateRecord>> {
  const design = resolveEmailDesign(input);
  const values = {
    name: input.name,
    kind: input.kind,
    subject: input.subject,
    blocks: input.blocks,
    page_background: design.pageBackground,
    content_background: design.contentBackground,
    text_color: design.textColor,
    accent_color: design.accentColor,
    font: design.font,
    width: design.width,
    updated_at: new Date().toISOString(),
  };

  const result = input.id
    ? await query<EmailTemplateRow>(
        () =>
          supabase
            .from("email_templates")
            .update(values)
            .eq("id", input.id)
            .eq("tenant_id", tenantId)
            .select(COLUMNS)
            .maybeSingle<EmailTemplateRow>(),
        "CRM_EMAIL_TEMPLATE_SAVE_FAILED",
      )
    : await query<EmailTemplateRow>(
        () =>
          supabase
            .from("email_templates")
            .insert({ tenant_id: tenantId, ...values })
            .select(COLUMNS)
            .single<EmailTemplateRow>(),
        "CRM_EMAIL_TEMPLATE_SAVE_FAILED",
      );

  if (!result.ok) return result;
  if (!result.data) {
    return { ok: false, error: new AppError("CRM_EMAIL_TEMPLATE_NOT_FOUND") };
  }
  return { ok: true, data: toRecord(result.data) };
}

export async function duplicateEmailTemplate(
  supabase: SupabaseClient,
  tenantId: string,
  id: string,
): Promise<Result<EmailTemplateRecord>> {
  const original = await getEmailTemplate(supabase, tenantId, id);
  if (!original.ok) return original;
  if (!original.data) {
    return { ok: false, error: new AppError("CRM_EMAIL_TEMPLATE_NOT_FOUND") };
  }
  return saveEmailTemplate(supabase, tenantId, {
    ...draftFromTemplate(original.data),
    name: copyEmailTemplateName(original.data.name),
  });
}

export async function deleteEmailTemplate(
  supabase: SupabaseClient,
  tenantId: string,
  id: string,
): Promise<Result<{ id: string }>> {
  const result = await query<{ id: string } | null>(
    () =>
      supabase
        .from("email_templates")
        .delete()
        .eq("id", id)
        .eq("tenant_id", tenantId)
        .select("id")
        .maybeSingle<{ id: string }>(),
    "CRM_EMAIL_TEMPLATE_SAVE_FAILED",
  );
  if (!result.ok) return result;
  if (!result.data) {
    return { ok: false, error: new AppError("CRM_EMAIL_TEMPLATE_NOT_FOUND") };
  }
  return { ok: true, data: result.data };
}
