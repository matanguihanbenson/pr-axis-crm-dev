import type { SupabaseClient } from "@supabase/supabase-js";
import { listPipelines, listStagesForPipelines } from "./pipeline";
import { query, type Result } from "./result";
import type { TeamPerson, TeamWorkByPerson } from "./team";

/**
 * The three workload counts per visible person, held to the signed-in
 * business and read as server counts. The caller passes only the people the
 * viewer may see, so a Staff member's read carries no other member's id.
 */

export type TeamWorkRead = {
  work: TeamWorkByPerson;
  dealListExact: boolean;
};

function taskCount(
  supabase: SupabaseClient,
  tenantId: string,
  userId: string,
  overdue: boolean,
  today: string,
): Promise<Result<number>> {
  return query(async () => {
    let request = supabase
      .from("tasks")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .eq("owner", userId)
      .eq("status", "open");
    if (overdue) request = request.lt("due_date", today);
    const { count, error } = await request;
    return { data: count ?? 0, error };
  });
}

function dealCount(
  supabase: SupabaseClient,
  tenantId: string,
  userId: string,
  pipelineId: string,
  openStageIds: string[],
): Promise<Result<number>> {
  return query(async () => {
    const { count, error } = await supabase
      .from("opportunities")
      .select("id, contact:contacts!inner(lifecycle, deleted_at)", {
        count: "exact",
        head: true,
      })
      .eq("tenant_id", tenantId)
      .eq("pipeline_id", pipelineId)
      .eq("action_owner", userId)
      .is("closed_at", null)
      .is("archived_at", null)
      .is("deleted_at", null)
      .in("stage_id", openStageIds)
      .is("contact.deleted_at", null)
      .eq("contact.lifecycle", "lead");
    return { data: count ?? 0, error };
  });
}

export async function readTeamWork(
  supabase: SupabaseClient,
  tenantId: string,
  today: string,
  people: TeamPerson[],
): Promise<Result<TeamWorkRead>> {
  const pipelines = await listPipelines(supabase, tenantId);
  if (!pipelines.ok) return pipelines;

  const stages = await listStagesForPipelines(
    supabase,
    pipelines.data.map((pipeline) => pipeline.id),
  );
  if (!stages.ok) return stages;

  const openStages = new Map<string, string[]>();
  for (const stage of stages.data) {
    if (stage.is_won || stage.is_lost) continue;
    const ids = openStages.get(stage.pipeline_id) ?? [];
    ids.push(stage.id);
    openStages.set(stage.pipeline_id, ids);
  }
  const openPipelines = pipelines.data
    .map((pipeline) => ({ id: pipeline.id, stageIds: openStages.get(pipeline.id) ?? [] }))
    .filter((pipeline) => pipeline.stageIds.length > 0);

  const rows = await Promise.all(
    people.map(async (person) => {
      const results = await Promise.all([
        taskCount(supabase, tenantId, person.userId, false, today),
        taskCount(supabase, tenantId, person.userId, true, today),
        ...openPipelines.map((pipeline) =>
          dealCount(supabase, tenantId, person.userId, pipeline.id, pipeline.stageIds),
        ),
      ]);
      const [openTasks, overdueTasks, ...deals] = results;
      if (!openTasks.ok) return openTasks;
      if (!overdueTasks.ok) return overdueTasks;
      let openDeals = 0;
      for (const deal of deals) {
        if (!deal.ok) return deal;
        openDeals += deal.data;
      }
      return {
        ok: true as const,
        data: {
          userId: person.userId,
          counts: {
            openTasks: openTasks.data,
            openDeals,
            overdueTasks: overdueTasks.data,
          },
        },
      };
    }),
  );

  const work: TeamWorkByPerson = {};
  for (const row of rows) {
    if (!row.ok) return row;
    work[row.data.userId] = row.data.counts;
  }
  return {
    ok: true,
    data: {
      work,
      dealListExact: pipelines.data.length === 1,
    },
  };
}
