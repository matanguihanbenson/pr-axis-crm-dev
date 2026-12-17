"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can, isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import {
  AUTOMATION_FORM,
  TEMPLATE_REQUIRED_MESSAGE,
  validateAutomationInput,
  type AutomationFormErrors,
} from "@/lib/automations";
import {
  createAutomation,
  deleteAutomation,
  setAutomationActive,
  updateAutomation,
} from "@/lib/db/automations";
import { getEmailTemplate } from "@/lib/db/email-templates";
import { planFeatureRefusal } from "@/lib/db/limits";
import { AppError, userMessage } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import { guardAction } from "@/lib/http/action-guard";
import { getServerSupabase } from "@/lib/supabase/server";

export type AutomationActionResult = {
  error: string | null;
  fieldErrors?: AutomationFormErrors;
  id?: string;
};

export type AutomationToggleResult = { error: string | null; enabled: boolean };

const NOT_SAVED =
  "The automation was not saved. Check the fields, then try again. If it keeps happening, contact pr-axis.";
const NOT_DELETED =
  "The automation was not deleted. Reload the page and try again. If it keeps happening, contact pr-axis.";

async function context() {
  const session = await getClientSession();
  if (!session.ok) throw session.error;
  await requireFeatureEnabled(session.data.tenant.id, "automations", "automations");
  if (!isClientRole(session.data.role) || !can(session.data.role, "settings.write")) {
    throw new AppError("CRM_UNAUTHORIZED", { detail: { reason: "Role cannot change automations" } });
  }
  const supabase = await getServerSupabase();
  if (!supabase) throw new AppError("CRM_CONFIG_MISSING");
  return { session: session.data, supabase };
}

async function caught(cause: unknown, fallback: string, tenantId?: string): Promise<string> {
  if (!(cause instanceof AppError)) throw cause;
  await failAction(cause, { tenantId, module: "automations" });
  return cause.code === "CRM_UNAUTHORIZED" || cause.code === "CRM_VALIDATION_FAILED"
    ? userMessage(cause.code, fallback)
    : fallback;
}

async function templateErrors(
  supabase: NonNullable<Awaited<ReturnType<typeof getServerSupabase>>>,
  tenantId: string,
  steps: Array<{ action: string; templateId?: string }>,
): Promise<AutomationFormErrors> {
  const errors: AutomationFormErrors = {};
  for (let index = 0; index < steps.length; index += 1) {
    const step = steps[index];
    if (!step || step.action !== "send_email" || !step.templateId) continue;
    const found = await getEmailTemplate(supabase, tenantId, step.templateId);
    if (!found.ok || !found.data) {
      errors[`steps.${index}.templateId`] = TEMPLATE_REQUIRED_MESSAGE;
    }
  }
  return errors;
}

async function stageErrors(
  supabase: NonNullable<Awaited<ReturnType<typeof getServerSupabase>>>,
  tenantId: string,
  input: { triggerType: string; triggerStageId?: string | null },
): Promise<AutomationFormErrors> {
  if (input.triggerType !== "deal_stage_changed" || !input.triggerStageId) return {};
  const found = await supabase
    .from("pipeline_stages")
    .select("id")
    .eq("tenant_id", tenantId)
    .eq("id", input.triggerStageId)
    .maybeSingle<{ id: string }>();
  if (found.error || !found.data) {
    return { triggerStageId: AUTOMATION_FORM.stageNotFound };
  }
  return {};
}

export async function createAutomationAction(input: unknown): Promise<AutomationActionResult> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    const tenant = session.tenant.id;
    tenantId = tenant;
    await requireFeatureEnabled(tenant, "automations", "automations");
    const featureRefusal = await planFeatureRefusal(supabase, tenant, "automations");
    if (featureRefusal) return { error: featureRefusal };

    const parsed = validateAutomationInput(input);
    if (!parsed.ok) {
      return { error: "Check the highlighted fields.", fieldErrors: parsed.errors };
    }
    const badTemplates = await templateErrors(supabase, tenant, parsed.data.steps);
    if (Object.keys(badTemplates).length > 0) {
      return { error: TEMPLATE_REQUIRED_MESSAGE, fieldErrors: badTemplates };
    }
    const badStage = await stageErrors(supabase, tenant, parsed.data);
    if (Object.keys(badStage).length > 0) {
      return { error: AUTOMATION_FORM.stageNotFound, fieldErrors: badStage };
    }

    const guarded = await guardAction(
      {
        scope: "automation-save",
        key: session.userId,
        limit: 60,
        windowMs: 60_000,
        maxBytes: 16 * 1024,
        payload: parsed.data,
        timeoutMs: 15_000,
      },
      () => createAutomation(supabase, tenant, parsed.data),
    );
    if (!guarded.ok) {
      return { error: await caught(new AppError("CRM_RATE_LIMITED"), NOT_SAVED, tenantId) };
    }
    const result = guarded.value;
    if (!result.ok) {
      if (result.error.detail?.duplicate) {
        return {
          error: AUTOMATION_FORM.duplicateName,
          fieldErrors: { name: AUTOMATION_FORM.duplicateName },
        };
      }
      return { error: await caught(result.error, NOT_SAVED, tenantId) };
    }
    revalidatePath("/automations");
    return { error: null, id: result.data.id };
  } catch (cause) {
    return { error: await caught(cause, NOT_SAVED, tenantId) };
  }
}

export async function updateAutomationAction(
  id: string,
  input: unknown,
): Promise<AutomationActionResult> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    const tenant = session.tenant.id;
    tenantId = tenant;
    if (!z.uuid().safeParse(id).success) {
      return { error: "That automation is not in this business." };
    }
    const featureRefusal = await planFeatureRefusal(supabase, tenant, "automations");
    if (featureRefusal) return { error: featureRefusal };

    const parsed = validateAutomationInput(input);
    if (!parsed.ok) {
      return { error: "Check the highlighted fields.", fieldErrors: parsed.errors };
    }
    const badTemplates = await templateErrors(supabase, tenant, parsed.data.steps);
    if (Object.keys(badTemplates).length > 0) {
      return { error: TEMPLATE_REQUIRED_MESSAGE, fieldErrors: badTemplates };
    }
    const badStage = await stageErrors(supabase, tenant, parsed.data);
    if (Object.keys(badStage).length > 0) {
      return { error: AUTOMATION_FORM.stageNotFound, fieldErrors: badStage };
    }

    const guarded = await guardAction(
      {
        scope: "automation-save",
        key: session.userId,
        limit: 60,
        windowMs: 60_000,
        maxBytes: 16 * 1024,
        payload: { id, ...parsed.data },
        timeoutMs: 15_000,
      },
      () => updateAutomation(supabase, tenant, id, parsed.data),
    );
    if (!guarded.ok) {
      return { error: await caught(new AppError("CRM_RATE_LIMITED"), NOT_SAVED, tenantId) };
    }
    const result = guarded.value;
    if (!result.ok) {
      if (result.error.detail?.duplicate) {
        return {
          error: AUTOMATION_FORM.duplicateName,
          fieldErrors: { name: AUTOMATION_FORM.duplicateName },
        };
      }
      return { error: await caught(result.error, NOT_SAVED, tenantId) };
    }
    revalidatePath("/automations");
    return { error: null, id };
  } catch (cause) {
    return { error: await caught(cause, NOT_SAVED, tenantId) };
  }
}

export async function toggleAutomationAction(
  id: string,
  active: boolean,
): Promise<AutomationToggleResult> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(id).success) {
      return { error: "That automation is not in this business.", enabled: !active };
    }
    const result = await setAutomationActive(supabase, tenantId, id, active);
    if (!result.ok) {
      return {
        error: await caught(result.error, "The automation was not changed. Try again.", tenantId),
        enabled: !active,
      };
    }
    revalidatePath("/automations");
    return { error: null, enabled: result.data.active };
  } catch (cause) {
    return {
      error: await caught(cause, "The automation was not changed. Try again.", tenantId),
      enabled: !active,
    };
  }
}

export async function deleteAutomationAction(id: string): Promise<{ error: string | null }> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(id).success) {
      return { error: "That automation is not in this business." };
    }
    const result = await deleteAutomation(supabase, tenantId, id);
    if (!result.ok) return { error: await caught(result.error, NOT_DELETED, tenantId) };
    revalidatePath("/automations");
    return { error: null };
  } catch (cause) {
    return { error: await caught(cause, NOT_DELETED, tenantId) };
  }
}
