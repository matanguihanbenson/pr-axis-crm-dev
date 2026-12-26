"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { changeFollowUp } from "@/lib/db/follow-up";
import { followUpChange, followUpFields } from "@/lib/follow-up";
import { guardAction } from "@/lib/http/action-guard";

export async function saveFollowUp(id: string, version: string, input: unknown) {
  try {
    const {session, supabase} = await context();
    await requireFeatureEnabled(session.tenant.id, "core_crm", "pipeline");
    const change = followUpChange.safeParse(input);
    if (!z.uuid().safeParse(id).success || !z.iso.datetime({offset:true}).safeParse(version).success || !change.success)
      throw new AppError("CRM_VALIDATION_FAILED");
    const guarded = await guardAction(
      {
        scope: "follow-up",
        key: session.userId,
        limit: 100,
        windowMs: 60_000,
        maxBytes: 8 * 1024,
        payload: { id, version, input },
        timeoutMs: 15_000,
      },
      async () => {
        const result = await changeFollowUp(supabase, session.tenant.id, id, version, followUpFields(change.data));
        if (!result.ok) throw result.error;
        refresh();
        revalidatePath(`/contacts/${result.data.contact_id}`);
        return {error:null};
      },
    );
    if (!guarded.ok) throw new AppError("CRM_RATE_LIMITED");
    return guarded.value;
  } catch (cause) {
    return {error:await caught(cause,"core_crm","Follow-up could not be saved. Refresh the opportunity and check the assignee.")};
  }
}
import { can } from "@/lib/auth/roles";
import { dateInZone } from "@/lib/booking";
import { getClientSession } from "@/lib/auth/session";
import { recordActivity, userActor } from "@/lib/db/activity";
import { createCompany, listCompanyChoices, setContactCompany, updateCompany } from "@/lib/db/companies";
import { createLead, listContactChoices } from "@/lib/db/contacts";
import {
  createOpportunity,
  listOpportunityCards,
  moveOpportunity,
  updateOpportunity,
} from "@/lib/db/opportunities";
import {
  openPipelineCards,
  pipelineTags,
  type PipelineBoardData,
} from "@/lib/db/opportunities-board";
import { attachPipelineCardFacts } from "@/lib/db/pipeline-card-facts";
import {
  checkWrites,
  listFieldDefs,
  readFieldValuesForRecords,
  saveRecordFields,
  type FieldWrite,
} from "@/lib/db/custom-fields";
import type { Result } from "@/lib/db/result";
import {
  createPipeline,
  createStage,
  deletePipeline,
  deleteStage,
  getTenantCurrency,
  listPipelines,
  listStagesForPipeline,
  makePipelineDefault,
  moveContactToStage,
  renamePipeline,
  setPipelineArchived,
  setTenantCurrency,
  updateStage,
} from "@/lib/db/pipeline";
import { AppError, toAppError, userMessage } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import { getServerSupabase } from "@/lib/supabase/server";
import { query } from "@/lib/db/result";
import type { Company, Opportunity } from "@/lib/db/types";
import { dealMoveRefusal } from "@/lib/pipeline-move";

const NOT_SAVED =
  "The change was not saved. Reload the page and try again. If it keeps happening, contact pr-axis.";

const STAGE_NOT_CHANGED =
  "The stage was not changed. Reload the board and try again. If it keeps happening, contact pr-axis.";

const STAGE_UPDATE_FAILED =
  "The stage was not changed because the update did not go through. Reload the board and try again. If it keeps happening, contact pr-axis.";

const PIPELINE_NOT_SAVED =
  "The pipeline was not changed. Reload the page and try again. If it keeps happening, contact pr-axis.";

export type PipelineActionResult = { error: string | null; id?: string };

const choiceSearch = z.string().trim().max(120);

export async function searchOpportunityContacts(input: string) {
  try {
    const search = choiceSearch.parse(input);
    const { session, supabase } = await context();
    await requireFeatureEnabled(session.tenant.id, "core_crm", "pipeline");
    const result = await listContactChoices(supabase, session.tenant.id, search);
    if (!result.ok) throw result.error;
    return { options: result.data.map(row => ({
      id: row.id,
      label: row.name,
      description: row.phone ?? row.email ?? undefined,
      company: row.company && { id: row.company.id, label: row.company.name },
    })) };
  } catch (cause) {
    return { error: await caught(cause, "pipeline", "Contacts could not load. Reopen the list and try again.") };
  }
}

export async function searchOpportunityCompanies(input: string) {
  try {
    const search = choiceSearch.parse(input);
    const { session, supabase } = await context();
    await requireFeatureEnabled(session.tenant.id, "core_crm", "pipeline");
    const result = await listCompanyChoices(supabase, session.tenant.id, search);
    if (!result.ok) throw result.error;
    return { options: result.data.map(row => ({ id: row.id, label: row.name })) };
  } catch (cause) {
    return { error: await caught(cause, "pipeline", "Companies could not load. Reopen the list and try again.") };
  }
}

async function context() {
  const session = await getClientSession();
  if (!session.ok) throw session.error;
  if (!can(session.data.role, "contacts.write")) {
    throw new AppError("CRM_UNAUTHORIZED", { detail: { reason: "Role cannot write the pipeline" } });
  }
  const supabase = await getServerSupabase();
  if (!supabase) throw new AppError("CRM_CONFIG_MISSING");
  return { session: session.data, supabase };
}

/**
 * Structure is Owner-only until the roles and permissions spec ships
 * pipeline.manage. That spec is not in the repo yet, so this build records the
 * dependency instead of inventing a permission system of its own.
 */
async function structureContext() {
  const session = await getClientSession();
  if (!session.ok) throw session.error;
  if (!can(session.data.role, "settings.write")) {
    throw new AppError("CRM_UNAUTHORIZED", { detail: { reason: "Role cannot manage pipelines" } });
  }
  const supabase = await getServerSupabase();
  if (!supabase) throw new AppError("CRM_CONFIG_MISSING");
  return { session: session.data, supabase };
}

async function caught(
  cause: unknown,
  module: string,
  fallback: string,
  tenantId?: string,
): Promise<string> {
  if (!(cause instanceof AppError)) throw cause;
  await failAction(cause, { tenantId, module });
  return cause.code === "CRM_UNAUTHORIZED" || cause.code === "CRM_VALIDATION_FAILED"
    ? userMessage(cause.code, fallback)
    : fallback;
}

function refresh() {
  revalidatePath("/pipeline");
  revalidatePath("/contacts");
  revalidatePath("/dashboard");
}

const tagsSchema = z
  .array(z.string().trim().min(1).max(40))
  .max(12)
  .default([]);

const valueSchema = z.object({
  amount: z.number().finite().nonnegative().nullable().default(null),
  currency: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{3}$/)
    .nullable()
    .default(null),
  rate: z.number().finite().positive().nullable().default(null),
});

const opportunitySchema = z.object({
  pipelineId: z.string().uuid(),
  stageId: z.string().uuid(),
  contactId: z.string().uuid(),
  title: z.string().trim().min(1).max(200),
  tags: tagsSchema,
  expectedCloseDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .default(null),
  notes: z.string().trim().max(4000).nullable().default(null),
  value: valueSchema,
  fields: z.record(z.string(), z.string()).optional(),
});

async function tenantCurrency(supabase: Awaited<ReturnType<typeof getServerSupabase>>, tenantId: string) {
  if (!supabase) return null;
  const result = await getTenantCurrency(supabase, tenantId);
  return result.ok ? result.data : null;
}

async function prepareDealFields(
  supabase: NonNullable<Awaited<ReturnType<typeof getServerSupabase>>>,
  tenantId: string,
  raw: Record<string, string> | undefined,
): Promise<Result<FieldWrite[]>> {
  const defs = await listFieldDefs(supabase, tenantId, "deal");
  if (!defs.ok) return defs;
  return checkWrites(defs.data.active, raw ?? {});
}

async function saveDealFields(
  supabase: NonNullable<Awaited<ReturnType<typeof getServerSupabase>>>,
  tenantId: string,
  writes: FieldWrite[],
  dealId: string,
): Promise<{ error: string | null }> {
  if (writes.length === 0) return { error: null };
  const saved = await saveRecordFields(supabase, tenantId, writes, dealId);
  if (!saved.ok) {
    await failAction(saved.error, { tenantId, module: "pipeline" });
    return { error: "The deal was saved, but a field value was not. Try again." };
  }
  return { error: null };
}

export async function createOpportunityAction(
  input: unknown,
): Promise<PipelineActionResult> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    const parsed = opportunitySchema.safeParse(input);
    if (!parsed.success) {
      return {
        error: await failAction(
          new AppError("CRM_VALIDATION_FAILED", { detail: { issues: parsed.error.issues } }),
          { tenantId, module: "pipeline" },
        ),
      };
    }

    const writes = await prepareDealFields(supabase, tenantId, parsed.data.fields);
    if (!writes.ok) {
      await failAction(writes.error, { tenantId, module: "pipeline" });
      return { error: writes.error.message };
    }

    const result = await createOpportunity(
      supabase,
      tenantId,
      {
        ...parsed.data,
        value: {
          amount: parsed.data.value.amount,
          currency: parsed.data.value.currency?.toUpperCase() ?? null,
          rate: parsed.data.value.rate,
        },
      },
      await tenantCurrency(supabase, tenantId),
    );
    if (!result.ok) {
      await failAction(result.error, { tenantId, module: "pipeline" });
      return { error: NOT_SAVED };
    }
    const savedFields = await saveDealFields(supabase, tenantId, writes.data, result.data.id);
    if (savedFields.error) return { error: savedFields.error };

    await recordActivity({
      tenantId,
      actor: userActor(session),
      action: "deal.created",
      targetType: "deal",
      targetLabel: result.data.title || parsed.data.title,
      targetId: result.data.id,
    });

    refresh();
    revalidatePath(`/pipeline/${result.data.id}`);
    return { error: null, id: result.data.id };
  } catch (cause) {
    return { error: await caught(cause, "pipeline", NOT_SAVED, tenantId) };
  }
}

const opportunityPatchSchema = opportunitySchema.partial().extend({
  id: z.string().uuid(),
});

export async function updateOpportunityAction(
  input: unknown,
): Promise<PipelineActionResult> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    const parsed = opportunityPatchSchema.safeParse(input);
    if (!parsed.success) {
      return {
        error: await failAction(
          new AppError("CRM_VALIDATION_FAILED", { detail: { issues: parsed.error.issues } }),
          { tenantId, module: "pipeline" },
        ),
      };
    }

    const { id, value, fields: rawFields, ...patch } = parsed.data;
    const writes = await prepareDealFields(supabase, tenantId, rawFields);
    if (!writes.ok) {
      await failAction(writes.error, { tenantId, module: "pipeline" });
      return { error: writes.error.message };
    }

    const result = await updateOpportunity(
      supabase,
      tenantId,
      id,
      {
        ...patch,
        ...(value
          ? {
              value: {
                amount: value.amount ?? null,
                currency: value.currency?.toUpperCase() ?? null,
                rate: value.rate ?? null,
              },
            }
          : {}),
      },
      await tenantCurrency(supabase, tenantId),
    );
    if (!result.ok) {
      await failAction(result.error, { tenantId, module: "pipeline" });
      return { error: NOT_SAVED };
    }
    const savedFields = await saveDealFields(supabase, tenantId, writes.data, result.data.id);
    if (savedFields.error) return { error: savedFields.error };

    await recordActivity({
      tenantId,
      actor: userActor(session),
      action: "deal.updated",
      targetType: "deal",
      targetLabel: result.data.title || parsed.data.title || "Unknown deal",
      targetId: result.data.id,
    });

    refresh();
    revalidatePath(`/pipeline/${result.data.id}`);
    return { error: null, id: result.data.id };
  } catch (cause) {
    return { error: await caught(cause, "pipeline", NOT_SAVED, tenantId) };
  }
}

export async function moveOpportunityAction(
  opportunityId: string,
  stageId: string,
): Promise<{ error: string | null; deal?: Opportunity }> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    await requireFeatureEnabled(tenantId, "core_crm", "pipeline");
    if (!z.string().uuid().safeParse(opportunityId).success || !z.string().uuid().safeParse(stageId).success) {
      return {
        error: await failAction(
          new AppError("CRM_VALIDATION_FAILED", { detail: { fields: ["opportunityId", "stageId"] } }),
          { tenantId, module: "pipeline" },
        ),
      };
    }

    const dealLookup = await query<{ id: string; pipeline_id: string } | null>(() =>
      supabase
        .from("opportunities")
        .select("id, pipeline_id")
        .eq("tenant_id", tenantId)
        .eq("id", opportunityId)
        .maybeSingle<{ id: string; pipeline_id: string }>(),
    );
    if (!dealLookup.ok) {
      const logged = await failAction(dealLookup.error, { tenantId, module: "pipeline" }, STAGE_NOT_CHANGED);
      return { error: logged };
    }

    const stageLookup = await query<{
      id: string;
      pipeline_id: string;
      is_won: boolean;
      is_lost: boolean;
    } | null>(() =>
      supabase
        .from("pipeline_stages")
        .select("id, pipeline_id, is_won, is_lost")
        .eq("tenant_id", tenantId)
        .eq("id", stageId)
        .maybeSingle<{ id: string; pipeline_id: string; is_won: boolean; is_lost: boolean }>(),
    );
    if (!stageLookup.ok) {
      const logged = await failAction(stageLookup.error, { tenantId, module: "pipeline" }, STAGE_NOT_CHANGED);
      return { error: logged };
    }

    const refusal = dealMoveRefusal({
      deal: dealLookup.data ? { pipeline_id: dealLookup.data.pipeline_id } : null,
      stage: stageLookup.data
        ? {
            pipeline_id: stageLookup.data.pipeline_id,
            is_won: stageLookup.data.is_won,
            is_lost: stageLookup.data.is_lost,
          }
        : null,
    });
    if (refusal) {
      await failAction(
        new AppError("CRM_VALIDATION_FAILED", { detail: { field: "stage", reason: refusal } }),
        { tenantId, module: "pipeline" },
      );
      return { error: refusal };
    }

    const result = await moveOpportunity(supabase, tenantId, opportunityId, stageId);
    if (!result.ok) {
      const logged = await failAction(result.error, { tenantId, module: "pipeline" }, STAGE_NOT_CHANGED);
      return { error: result.error.code === "CRM_WORKFLOW_FAILED" ? STAGE_UPDATE_FAILED : logged };
    }

    await recordActivity({
      tenantId,
      actor: userActor(session),
      action: "deal.updated",
      targetType: "deal",
      targetLabel: result.data.title || "Unknown deal",
      targetId: result.data.id,
    });

    refresh();
    return { error: null, deal: result.data };
  } catch (cause) {
    return { error: await caught(cause, "pipeline", STAGE_NOT_CHANGED, tenantId) };
  }
}

/** The contact form's stage field still moves a card in the default pipeline. */
export async function moveContactStageAction(
  contactId: string,
  stage: string,
): Promise<{ error: string | null }> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    if (!contactId || !stage) {
      return {
        error: await failAction(
          new AppError("CRM_VALIDATION_FAILED", { detail: { fields: ["contactId", "stage"] } }),
          { tenantId, module: "pipeline" },
        ),
      };
    }

    const result = await moveContactToStage(supabase, tenantId, contactId, stage);
    if (!result.ok) {
      const logged = await failAction(result.error, { tenantId, module: "pipeline" }, STAGE_NOT_CHANGED);
      return { error: result.error.code === "CRM_WORKFLOW_FAILED" ? STAGE_UPDATE_FAILED : logged };
    }

    refresh();
    return { error: null };
  } catch (cause) {
    return { error: await caught(cause, "pipeline", STAGE_NOT_CHANGED, tenantId) };
  }
}

const pipelineNameSchema = z.string().trim().min(1).max(80);

export async function createPipelineAction(name: string): Promise<PipelineActionResult> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await structureContext();
    tenantId = session.tenant.id;
    if (!pipelineNameSchema.safeParse(name).success) {
      return {
        error: await failAction(
          new AppError("CRM_VALIDATION_FAILED", { detail: { field: "name" } }),
          { tenantId, module: "pipeline" },
        ),
      };
    }

    const result = await createPipeline(supabase, tenantId, name);
    if (!result.ok) {
      await failAction(result.error, { tenantId, module: "pipeline" });
      return { error: PIPELINE_NOT_SAVED };
    }
    refresh();
    return { error: null, id: result.data.id };
  } catch (cause) {
    return { error: await caught(cause, "pipeline", PIPELINE_NOT_SAVED, tenantId) };
  }
}

export async function renamePipelineAction(
  pipelineId: string,
  name: string,
): Promise<PipelineActionResult> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await structureContext();
    tenantId = session.tenant.id;
    if (!z.string().uuid().safeParse(pipelineId).success || !pipelineNameSchema.safeParse(name).success) {
      return {
        error: await failAction(
          new AppError("CRM_VALIDATION_FAILED", { detail: { fields: ["pipelineId", "name"] } }),
          { tenantId, module: "pipeline" },
        ),
      };
    }

    const result = await renamePipeline(supabase, tenantId, pipelineId, name);
    if (!result.ok) {
      await failAction(result.error, { tenantId, module: "pipeline" });
      return { error: PIPELINE_NOT_SAVED };
    }
    refresh();
    return { error: null, id: result.data.id };
  } catch (cause) {
    return { error: await caught(cause, "pipeline", PIPELINE_NOT_SAVED, tenantId) };
  }
}

export async function setPipelineArchivedAction(
  pipelineId: string,
  archived: boolean,
): Promise<{ error: string | null }> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await structureContext();
    tenantId = session.tenant.id;
    const result = await setPipelineArchived(supabase, tenantId, pipelineId, archived);
    if (!result.ok) {
      await failAction(result.error, { tenantId, module: "pipeline" });
      return { error: PIPELINE_NOT_SAVED };
    }
    refresh();
    return { error: null };
  } catch (cause) {
    return { error: await caught(cause, "pipeline", PIPELINE_NOT_SAVED, tenantId) };
  }
}

export async function deletePipelineAction(
  pipelineId: string,
): Promise<{ error: string | null }> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await structureContext();
    tenantId = session.tenant.id;
    const result = await deletePipeline(supabase, tenantId, pipelineId);
    if (!result.ok) {
      await failAction(result.error, { tenantId, module: "pipeline" });
      return { error: PIPELINE_NOT_SAVED };
    }
    refresh();
    return { error: null };
  } catch (cause) {
    return { error: await caught(cause, "pipeline", PIPELINE_NOT_SAVED, tenantId) };
  }
}

export async function makeDefaultPipelineAction(
  pipelineId: string,
): Promise<{ error: string | null }> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await structureContext();
    tenantId = session.tenant.id;
    const result = await makePipelineDefault(supabase, pipelineId);
    if (!result.ok) {
      await failAction(result.error, { tenantId, module: "pipeline" });
      return { error: PIPELINE_NOT_SAVED };
    }
    refresh();
    return { error: null };
  } catch (cause) {
    return { error: await caught(cause, "pipeline", PIPELINE_NOT_SAVED, tenantId) };
  }
}

const stageSchema = z.object({
  pipelineId: z.string().uuid(),
  name: z.string().trim().min(1).max(60),
  isWon: z.boolean().default(false),
  isLost: z.boolean().default(false),
});

export async function createStageAction(input: unknown): Promise<PipelineActionResult> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await structureContext();
    tenantId = session.tenant.id;
    const parsed = stageSchema.safeParse(input);
    if (!parsed.success) {
      return {
        error: await failAction(
          new AppError("CRM_VALIDATION_FAILED", { detail: { issues: parsed.error.issues } }),
          { tenantId, module: "pipeline" },
        ),
      };
    }

    const existing = await listStagesForPipeline(supabase, parsed.data.pipelineId);
    if (!existing.ok) {
      await failAction(existing.error, { tenantId, module: "pipeline" });
      return { error: PIPELINE_NOT_SAVED };
    }
    if (existing.data.some((row) => row.name.toLowerCase() === parsed.data.name.toLowerCase())) {
      return {
        error: await failAction(
          new AppError("CRM_VALIDATION_FAILED", {
            detail: { field: "name", reason: "This pipeline already has that stage." },
          }),
          { tenantId, module: "pipeline" },
        ),
      };
    }

    const position = existing.data.reduce((max, row) => Math.max(max, row.position), -1) + 1;

    const created = await createStage(supabase, tenantId, {
      pipelineId: parsed.data.pipelineId,
      name: parsed.data.name,
      position,
      isWon: parsed.data.isWon,
      isLost: parsed.data.isLost,
    });
    if (!created.ok) {
      await failAction(created.error, { tenantId, module: "pipeline" });
      return { error: PIPELINE_NOT_SAVED };
    }
    refresh();
    return { error: null, id: created.data.id };
  } catch (cause) {
    return { error: await caught(cause, "pipeline", PIPELINE_NOT_SAVED, tenantId) };
  }
}

export async function updateStageAction(
  stageId: string,
  patch: { name?: string; isWon?: boolean; isLost?: boolean },
): Promise<PipelineActionResult> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await structureContext();
    tenantId = session.tenant.id;
    const parsed = z
      .object({
        name: z.string().trim().min(1).max(60).optional(),
        isWon: z.boolean().optional(),
        isLost: z.boolean().optional(),
      })
      .safeParse(patch);
    if (!z.string().uuid().safeParse(stageId).success || !parsed.success) {
      return {
        error: await failAction(
          new AppError("CRM_VALIDATION_FAILED", { detail: { field: "stage" } }),
          { tenantId, module: "pipeline" },
        ),
      };
    }

    const result = await updateStage(supabase, tenantId, stageId, parsed.data);
    if (!result.ok) {
      await failAction(result.error, { tenantId, module: "pipeline" });
      return { error: PIPELINE_NOT_SAVED };
    }
    refresh();
    return { error: null, id: result.data.id };
  } catch (cause) {
    return { error: await caught(cause, "pipeline", PIPELINE_NOT_SAVED, tenantId) };
  }
}

export async function deleteStageAction(
  stageId: string,
  destinationStageId: string | null,
): Promise<{ error: string | null }> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await structureContext();
    tenantId = session.tenant.id;
    const result = await deleteStage(supabase, tenantId, stageId, destinationStageId);
    if (!result.ok) {
      await failAction(result.error, { tenantId, module: "pipeline" });
      return { error: PIPELINE_NOT_SAVED };
    }
    refresh();
    return { error: null };
  } catch (cause) {
    return { error: await caught(cause, "pipeline", PIPELINE_NOT_SAVED, tenantId) };
  }
}

export async function setCurrencyAction(code: string): Promise<{ error: string | null }> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await structureContext();
    tenantId = session.tenant.id;
    if (!/^[A-Za-z]{3}$/.test(code.trim())) {
      return {
        error: await failAction(
          new AppError("CRM_VALIDATION_FAILED", { detail: { field: "currency" } }),
          { tenantId, module: "pipeline" },
        ),
      };
    }
    const result = await setTenantCurrency(supabase, code.trim().toUpperCase());
    if (!result.ok) {
      await failAction(result.error, { tenantId, module: "pipeline" });
      return { error: PIPELINE_NOT_SAVED };
    }
    refresh();
    return { error: null };
  } catch (cause) {
    return { error: await caught(cause, "pipeline", PIPELINE_NOT_SAVED, tenantId) };
  }
}

const companySchema = z.object({
  name: z.string().trim().min(1).max(120),
  phone: z.string().trim().max(40).nullable().default(null),
  email: z.string().trim().email().max(200).nullable().default(null),
  website: z.string().trim().max(200).nullable().default(null),
  notes: z.string().trim().max(2000).nullable().default(null),
});

export async function createCompanyAction(
  input: unknown,
): Promise<{ error: string | null; company?: Company; existing?: boolean }> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    const parsed = companySchema.safeParse(input);
    if (!parsed.success) {
      return {
        error: await failAction(
          new AppError("CRM_VALIDATION_FAILED", { detail: { issues: parsed.error.issues } }),
          { tenantId, module: "pipeline" },
        ),
      };
    }

    const result = await createCompany(supabase, tenantId, parsed.data);
    if (!result.ok) {
      await failAction(result.error, { tenantId, module: "pipeline" });
      return { error: NOT_SAVED };
    }
    if (!result.data.existing) {
      await recordActivity({
        tenantId,
        actor: userActor(session),
        action: "company.created",
        targetType: "company",
        targetLabel: result.data.company.name,
        targetId: result.data.company.id,
      });
    }
    refresh();
    return { error: null, company: result.data.company, existing: result.data.existing };
  } catch (cause) {
    return { error: await caught(cause, "pipeline", NOT_SAVED, tenantId) };
  }
}

export async function updateCompanyAction(
  companyId: string,
  name: string,
): Promise<{ error: string | null }> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    const parsed = z.string().trim().min(1).max(120).safeParse(name);
    if (!z.string().uuid().safeParse(companyId).success || !parsed.success) {
      return {
        error: await failAction(
          new AppError("CRM_VALIDATION_FAILED", { detail: { field: "company" } }),
          { tenantId, module: "pipeline" },
        ),
      };
    }

    const result = await updateCompany(supabase, tenantId, companyId, { name: parsed.data });
    if (!result.ok) {
      await failAction(result.error, { tenantId, module: "pipeline" });
      return { error: NOT_SAVED };
    }
    await recordActivity({
      tenantId,
      actor: userActor(session),
      action: "company.updated",
      targetType: "company",
      targetLabel: parsed.data,
      targetId: companyId,
    });
    refresh();
    return { error: null };
  } catch (cause) {
    return { error: await caught(cause, "pipeline", NOT_SAVED, tenantId) };
  }
}

export async function setContactCompanyAction(
  contactId: string,
  companyId: string | null,
): Promise<{ error: string | null }> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    if (!z.string().uuid().safeParse(contactId).success) {
      return {
        error: await failAction(
          new AppError("CRM_VALIDATION_FAILED", { detail: { field: "contact" } }),
          { tenantId, module: "pipeline" },
        ),
      };
    }

    const result = await setContactCompany(supabase, tenantId, contactId, companyId);
    if (!result.ok) {
      await failAction(result.error, { tenantId, module: "pipeline" });
      return { error: NOT_SAVED };
    }
    refresh();
    return { error: null };
  } catch (cause) {
    return { error: await caught(cause, "pipeline", NOT_SAVED, tenantId) };
  }
}

/** Quick add creates a contact inline with only a name and a phone. */
export async function createContactInlineAction(
  name: string,
  phone: string,
): Promise<{ error: string | null; contact?: { id: string; name: string } }> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    const parsed = z
      .object({ name: z.string().trim().min(1).max(120), phone: z.string().trim().min(4).max(40) })
      .safeParse({ name, phone });
    if (!parsed.success) {
      return {
        error: await failAction(
          new AppError("CRM_VALIDATION_FAILED", { detail: { fields: ["name", "phone"] } }),
          { tenantId, module: "pipeline" },
        ),
      };
    }

    const result = await createLead(supabase, tenantId, {
      name: parsed.data.name,
      phone: parsed.data.phone,
      source: "manual",
    });
    if (!result.ok) {
      await failAction(result.error, { tenantId, module: "pipeline" });
      return { error: NOT_SAVED };
    }
    if (!result.data.created) {
      return {
        error:
          "This person is already on your list. Open the record and add a note, so the history stays in one place.",
      };
    }
    await recordActivity({
      tenantId,
      actor: userActor(session),
      action: "contact.created",
      targetType: "contact",
      targetLabel: result.data.contact.name,
      targetId: result.data.contact.id,
    });
    refresh();
    return {
      error: null,
      contact: { id: result.data.contact.id, name: result.data.contact.name },
    };
  } catch (cause) {
    return { error: await caught(cause, "pipeline", NOT_SAVED, tenantId) };
  }
}

const pipelineViewInput = z.object({ pipelineId: z.uuid() });

/** One pipeline's open cards and field values, checked against this business. */
export async function loadPipelineViewAction(input: {
  pipelineId: string;
}): Promise<{ ok: true; data: PipelineBoardData } | { ok: false; error: string }> {
  const parsed = pipelineViewInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Choose a pipeline from your list." };

  let tenantId: string | undefined;
  try {
    const session = await getClientSession();
    if (!session.ok) throw session.error;
    tenantId = session.data.tenant.id;
    await requireFeatureEnabled(tenantId, "core_crm", "pipeline");

    const supabase = await getServerSupabase();
    if (!supabase) throw new AppError("CRM_CONFIG_MISSING");

    const all = await listPipelines(supabase, tenantId);
    if (!all.ok) throw all.error;
    const pipeline = all.data.find(
      (row) => row.archived_at === null && row.id === parsed.data.pipelineId,
    );
    if (!pipeline) return { ok: false, error: "That pipeline is not in this business." };

    const [stages, cards, dealFields] = await Promise.all([
      listStagesForPipeline(supabase, pipeline.id),
      listOpportunityCards(supabase, pipeline.id, { openLeadsOnly: true }),
      listFieldDefs(supabase, tenantId, "deal"),
    ]);
    if (!stages.ok) throw stages.error;
    if (!cards.ok) throw cards.error;
    if (!dealFields.ok) throw dealFields.error;

    const openCards = openPipelineCards(cards.data, stages.data);
    const allTags = pipelineTags(cards.data);
    const [values, facts] = await Promise.all([
      readFieldValuesForRecords(
        supabase,
        tenantId,
        dealFields.data.active.map((field) => field.id),
        openCards.map((card) => card.id),
      ),
      attachPipelineCardFacts(
        supabase,
        tenantId,
        openCards,
        dateInZone(new Date(), session.data.tenant.timezone ?? "UTC"),
      ),
    ]);
    if (!values.ok) throw values.error;
    if (!facts.ok) throw facts.error;

    return {
      ok: true,
      data: {
        stages: stages.data,
        cards: facts.data,
        allTags,
        dealFieldValues: values.data,
      },
    };
  } catch (cause) {
    const error = toAppError(cause, "CRM_DATA_FAILED");
    return {
      ok: false,
      error: await failAction(
        error,
        { tenantId, module: "pipeline" },
        "The pipeline could not load. Try again.",
      ),
    };
  }
}
