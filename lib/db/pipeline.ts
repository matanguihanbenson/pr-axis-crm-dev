import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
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
 * A stage belongs to this tenant's board; anything else would put a contact in a
 * column the board never draws and another tenant never defined. The board and
 * the contact form both write a stage, so both check it here.
 */
export async function requireStage(
  supabase: SupabaseClient,
  tenantId: string,
  stage: string,
): Promise<Result<null>> {
  const stages = await listStages(supabase, tenantId);
  if (!stages.ok) return stages;

  if (!stages.data.some((row) => row.name === stage)) {
    return {
      ok: false,
      error: new AppError("CRM_VALIDATION_FAILED", {
        detail: {
          field: "stage",
          reason: "That stage is not on this client's pipeline.",
        },
      }),
    };
  }

  return { ok: true, data: null };
}

/** Move a lead to another stage on this tenant's board. */
export async function moveContactToStage(
  supabase: SupabaseClient,
  tenantId: string,
  contactId: string,
  stage: string,
): Promise<Result<null>> {
  const valid = await requireStage(supabase, tenantId, stage);
  if (!valid.ok) return valid;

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
