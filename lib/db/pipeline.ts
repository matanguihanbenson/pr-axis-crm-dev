import type { SupabaseClient } from "@supabase/supabase-js";
import type { PipelineStage } from "./types";
import { query, type Result } from "./result";

export async function listStages(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<Result<PipelineStage[]>> {
  return query<PipelineStage[]>(() =>
    supabase
      .from("pipeline_stages")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("position", { ascending: true }),
  );
}

export async function createStage(
  supabase: SupabaseClient,
  tenantId: string,
  input: { name: string; position: number; isWon?: boolean; isLost?: boolean },
): Promise<Result<PipelineStage>> {
  return query<PipelineStage>(() =>
    supabase
      .from("pipeline_stages")
      .insert({
        tenant_id: tenantId,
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
  patch: { name?: string; position?: number },
): Promise<Result<PipelineStage>> {
  return query<PipelineStage>(() =>
    supabase
      .from("pipeline_stages")
      .update({ ...patch, updated_at: new Date().toISOString() })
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
): Promise<Result<null>> {
  return query<null>(async () => {
    const result = await supabase
      .from("pipeline_stages")
      .delete()
      .eq("tenant_id", tenantId)
      .eq("id", stageId);
    return { data: null, error: result.error };
  });
}

/**
 * Move a lead to another stage. Contacts and the pipeline board share the same
 * rows, so this is the only implementation of a stage change.
 */
export async function moveContactToStage(
  supabase: SupabaseClient,
  tenantId: string,
  contactId: string,
  stage: string,
): Promise<Result<null>> {
  return query<null>(async () => {
    const result = await supabase
      .from("contacts")
      .update({
        stage,
        last_activity_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("tenant_id", tenantId)
      .eq("id", contactId);
    return { data: null, error: result.error };
  });
}
