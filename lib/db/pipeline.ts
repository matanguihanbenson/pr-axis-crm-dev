import type { SupabaseClient } from "@supabase/supabase-js";
import { fireAutomationTrigger } from "@/lib/automations-hooks";
import { AppError } from "@/lib/errors";
import type { Pipeline, PipelineStage, Tenant } from "./types";
import { query, type Result } from "./result";

const DEFAULT_PIPELINE = "Contacts";

export async function listPipelines(
  supabase: SupabaseClient,
  tenantId: string,
  options: { includeArchived?: boolean } = {},
): Promise<Result<Pipeline[]>> {
  return query<Pipeline[]>(() => {
    let request = supabase
      .from("pipelines")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("position", { ascending: true })
      .order("created_at", { ascending: true });
    if (!options.includeArchived) request = request.is("archived_at", null);
    return request;
  });
}

export async function getDefaultPipeline(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<Result<Pipeline | null>> {
  return query<Pipeline | null>(() =>
    supabase
      .from("pipelines")
      .select("*")
      .eq("tenant_id", tenantId)
      .eq("is_default", true)
      .maybeSingle<Pipeline>(),
  );
}

/** The board every older reader still means: the tenant's default pipeline. */
export async function listStages(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<Result<PipelineStage[]>> {
  const pipeline = await getDefaultPipeline(supabase, tenantId);
  if (!pipeline.ok) return pipeline;
  if (!pipeline.data) return { ok: true, data: [] };
  return listStagesForPipeline(supabase, pipeline.data.id);
}

export async function listStagesForPipeline(
  supabase: SupabaseClient,
  pipelineId: string,
): Promise<Result<PipelineStage[]>> {
  return query<PipelineStage[]>(() =>
    supabase
      .from("pipeline_stages")
      .select("*")
      .eq("pipeline_id", pipelineId)
      .order("position", { ascending: true }),
  );
}

export async function listStagesForPipelines(
  supabase: SupabaseClient,
  pipelineIds: string[],
): Promise<Result<PipelineStage[]>> {
  if (pipelineIds.length === 0) return { ok: true, data: [] };
  return query<PipelineStage[]>(() =>
    supabase
      .from("pipeline_stages")
      .select("*")
      .in("pipeline_id", pipelineIds)
      .order("position", { ascending: true }),
  );
}

export async function createPipeline(
  supabase: SupabaseClient,
  tenantId: string,
  name: string,
): Promise<Result<Pipeline>> {
  const existing = await listPipelines(supabase, tenantId, { includeArchived: true });
  if (!existing.ok) return existing;
  const position = existing.data.reduce((max, row) => Math.max(max, row.position), -1) + 1;

  return query<Pipeline>(() =>
    supabase
      .rpc("create_pipeline", { p_name: name, p_position: position })
      .single<Pipeline>(),
  );
}

export async function renamePipeline(
  supabase: SupabaseClient,
  tenantId: string,
  pipelineId: string,
  name: string,
): Promise<Result<Pipeline>> {
  return query<Pipeline>(() =>
    supabase
      .from("pipelines")
      .update({ name, updated_at: new Date().toISOString() })
      .eq("tenant_id", tenantId)
      .eq("id", pipelineId)
      .select("*")
      .single<Pipeline>(),
  );
}

export async function setPipelineArchived(
  supabase: SupabaseClient,
  tenantId: string,
  pipelineId: string,
  archived: boolean,
): Promise<Result<Pipeline>> {
  return query<Pipeline>(() =>
    supabase
      .from("pipelines")
      .update({ archived_at: archived ? new Date().toISOString() : null })
      .eq("tenant_id", tenantId)
      .eq("id", pipelineId)
      .select("*")
      .single<Pipeline>(),
  );
}

export async function deletePipeline(
  supabase: SupabaseClient,
  tenantId: string,
  pipelineId: string,
): Promise<Result<null>> {
  return query<null>(async () => {
    const { error } = await supabase.rpc("delete_pipeline", { p_pipeline_id: pipelineId });
    if (error) return { data: null, error };
    const check = await supabase
      .from("pipelines")
      .select("id")
      .eq("tenant_id", tenantId)
      .eq("id", pipelineId)
      .maybeSingle();
    if (check.error) return { data: null, error: check.error };
    if (check.data) {
      throw new AppError("CRM_VALIDATION_FAILED", {
        detail: { field: "pipeline", reason: "The pipeline was not deleted." },
      });
    }
    return { data: null, error: null };
  });
}

export async function makePipelineDefault(
  supabase: SupabaseClient,
  pipelineId: string,
): Promise<Result<null>> {
  return query<null>(async () => {
    const { error } = await supabase.rpc("make_pipeline_default", { p_pipeline_id: pipelineId });
    return { data: null, error };
  });
}

export async function createStage(
  supabase: SupabaseClient,
  tenantId: string,
  input: { name: string; position: number; isWon?: boolean; isLost?: boolean; pipelineId?: string },
): Promise<Result<PipelineStage>> {
  let pipelineId = input.pipelineId;
  if (!pipelineId) {
    const pipeline = await getDefaultPipeline(supabase, tenantId);
    if (!pipeline.ok) return pipeline;
    if (!pipeline.data) {
      return {
        ok: false,
        error: new AppError("CRM_VALIDATION_FAILED", { detail: { field: "pipeline" } }),
      };
    }
    pipelineId = pipeline.data.id;
  }

  return query<PipelineStage>(() =>
    supabase
      .from("pipeline_stages")
      .insert({
        tenant_id: tenantId,
        pipeline_id: pipelineId,
        name: input.name,
        position: input.position,
        is_won: input.isWon ?? false,
        is_lost: input.isLost ?? false,
      })
      .select("*")
      .single<PipelineStage>(),
  );
}

export async function updateStage(
  supabase: SupabaseClient,
  tenantId: string,
  stageId: string,
  patch: { name?: string; position?: number; isWon?: boolean; isLost?: boolean },
): Promise<Result<PipelineStage>> {
  const write: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.name !== undefined) write.name = patch.name;
  if (patch.position !== undefined) write.position = patch.position;
  if (patch.isWon !== undefined) write.is_won = patch.isWon;
  if (patch.isLost !== undefined) write.is_lost = patch.isLost;

  return query<PipelineStage>(() =>
    supabase
      .from("pipeline_stages")
      .update(write)
      .eq("tenant_id", tenantId)
      .eq("id", stageId)
      .select("*")
      .single<PipelineStage>(),
  );
}

export async function deleteStage(
  supabase: SupabaseClient,
  tenantId: string,
  stageId: string,
  destinationStageId: string | null,
): Promise<Result<null>> {
  return query<null>(async () => {
    const { error } = await supabase.rpc("delete_pipeline_stage", {
      p_stage_id: stageId,
      p_destination_stage_id: destinationStageId,
    });
    return { data: null, error };
  });
}

/**
 * A stage belongs to this tenant's board; anything else would put a contact in a
 * column the board never draws and another tenant never defined.
 */
export async function requireStage(
  supabase: SupabaseClient,
  tenantId: string,
  stage: string,
): Promise<Result<PipelineStage>> {
  const pipeline = await getDefaultPipeline(supabase, tenantId);
  if (!pipeline.ok) return pipeline;
  if (!pipeline.data) {
    return {
      ok: false,
      error: new AppError("CRM_VALIDATION_FAILED", {
        detail: { field: "stage", reason: "This client has no pipeline yet." },
      }),
    };
  }

  const stages = await listStagesForPipeline(supabase, pipeline.data.id);
  if (!stages.ok) return stages;

  const match = stages.data.find((row) => row.name === stage);
  if (!match) {
    return {
      ok: false,
      error: new AppError("CRM_VALIDATION_FAILED", {
        detail: { field: "stage", reason: "That stage is not on this client's pipeline." },
      }),
    };
  }

  return { ok: true, data: match };
}

/**
 * The contact form still writes a stage by name. That write moves the contact's
 * most recent card in the default pipeline, or creates one in the chosen stage,
 * and the database mirrors the contact's stage from the card.
 */
export async function moveContactToStage(
  supabase: SupabaseClient,
  tenantId: string,
  contactId: string,
  stage: string,
): Promise<Result<null>> {
  const pipeline = await getDefaultPipeline(supabase, tenantId);
  if (!pipeline.ok) return pipeline;
  if (!pipeline.data) {
    return {
      ok: false,
      error: new AppError("CRM_VALIDATION_FAILED", { detail: { field: "pipeline" } }),
    };
  }

  const stageRow = await requireStage(supabase, tenantId, stage);
  if (!stageRow.ok) return stageRow;

  const defaultPipeline = pipeline.data.id;
  const movedDeals: Array<{ opportunityId: string; previousStageId: string }> = [];

  const result = await query<null>(async () => {
    const latest = await supabase
      .from("opportunities")
      .select("id, stage_id")
      .eq("tenant_id", tenantId)
      .eq("pipeline_id", defaultPipeline)
      .eq("contact_id", contactId)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle<{ id: string; stage_id: string }>();
    if (latest.error) return { data: null, error: latest.error };

    const now = new Date().toISOString();
    if (latest.data) {
      const { error } = await supabase
        .from("opportunities")
        .update({ stage_id: stageRow.data.id, updated_at: now })
        .eq("tenant_id", tenantId)
        .eq("id", latest.data.id);
      if (error) return { data: null, error };
      movedDeals.push({ opportunityId: latest.data.id, previousStageId: latest.data.stage_id });
    } else {
      const contact = await supabase
        .from("contacts")
        .select("name")
        .eq("tenant_id", tenantId)
        .eq("id", contactId)
        .maybeSingle<{ name: string }>();
      if (contact.error) return { data: null, error: contact.error };

      const position = await nextPosition(supabase, defaultPipeline, stageRow.data.id);
      if (!position.ok) return { data: null, error: position.error };

      const { error } = await supabase.from("opportunities").insert({
        tenant_id: tenantId,
        pipeline_id: defaultPipeline,
        stage_id: stageRow.data.id,
        contact_id: contactId,
        title: contact.data?.name ?? "Untitled",
        next_action: "Review this contact",
        action_due: null,
        position: position.data,
      });
      if (error) return { data: null, error };
    }

    const { error } = await supabase
      .from("contacts")
      .update({ last_activity_at: now })
      .eq("tenant_id", tenantId)
      .eq("id", contactId);
    return { data: null, error };
  });
  const movedDeal = movedDeals[0];
  if (result.ok && movedDeal && movedDeal.previousStageId !== stageRow.data.id) {
    await fireAutomationTrigger({
      tenantId,
      triggerType: "deal_stage_changed",
      sourceRecordId: movedDeal.opportunityId,
      contactId,
      stageId: stageRow.data.id,
    });
  }
  return result;
}

export async function nextPosition(
  supabase: SupabaseClient,
  pipelineId: string,
  stageId: string,
): Promise<Result<number>> {
  return query<number>(async () => {
    const { data, error } = await supabase
      .from("opportunities")
      .select("position")
      .eq("pipeline_id", pipelineId)
      .eq("stage_id", stageId)
      .order("position", { ascending: false })
      .limit(1)
      .maybeSingle<{ position: number }>();
    if (error) return { data: 0, error };
    return { data: (data?.position ?? -1) + 1, error: null };
  });
}

export async function getTenantCurrency(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<Result<string | null>> {
  return query<string | null>(async () => {
    const { data, error } = await supabase
      .from("tenants")
      .select("currency_code")
      .eq("id", tenantId)
      .maybeSingle<Pick<Tenant, "currency_code">>();
    return { data: data?.currency_code ?? null, error };
  });
}

export async function setTenantCurrency(
  supabase: SupabaseClient,
  code: string,
): Promise<Result<null>> {
  return query<null>(async () => {
    const { error } = await supabase.rpc("set_tenant_currency", { p_code: code });
    return { data: null, error };
  });
}

export { DEFAULT_PIPELINE };
