import type { SupabaseClient } from "@supabase/supabase-js";
import type { Opportunity, OpportunityCard } from "./types";
import { valueFields, type OpportunityValueInput } from "@/lib/pipeline-value";
import { nextPosition } from "./pipeline";
import { query, type Result } from "./result";

const CARD_SELECT =
  "*, contact:contacts!inner(id,name,phone,email,source,last_activity_at,replied,booked,no_show,job_done,review_left,deleted_at,company:companies(id,name,archived_at))";

type CardRow = Opportunity & {
  contact: OpportunityCard["contact"];
};

type CardStats = {
  contact_id: string;
  message_count: number | string;
  next_appointment: string | null;
};

export async function listOpportunityCards(
  supabase: SupabaseClient,
  pipelineId: string,
  options: { openLeadsOnly?: boolean } = {},
): Promise<Result<OpportunityCard[]>> {
  const opportunities = await query<CardRow[]>(() => {
    let cards = supabase
      .from("opportunities")
      .select(CARD_SELECT)
      .eq("pipeline_id", pipelineId)
      .is("contact.deleted_at", null);
    if (options.openLeadsOnly) cards = cards.eq("contact.lifecycle", "lead").is("closed_at", null);
    return cards
      .order("position", { ascending: true })
      .order("created_at", { ascending: true });
  });
  if (!opportunities.ok) return opportunities;
  if (opportunities.data.length === 0) return { ok: true, data: [] };

  const contactIds = [...new Set(opportunities.data.map((row) => row.contact_id))];
  const stats = await query<CardStats[]>(async () => {
    const { data, error } = await supabase.rpc("contact_card_stats", {
      p_contact_ids: contactIds,
    });
    return {
      data: (data ?? []) as CardStats[],
      error,
    };
  });
  if (!stats.ok) return stats;

  const byContact = new Map(stats.data.map((row) => [row.contact_id, row]));

  return {
    ok: true,
    data: opportunities.data.map((row) => {
      const stat = byContact.get(row.contact_id);
      return {
        ...row,
        message_count: Number(stat?.message_count ?? 0),
        next_appointment: stat?.next_appointment ?? null,
      };
    }),
  };
}

export async function getOpportunity(
  supabase: SupabaseClient,
  tenantId: string,
  opportunityId: string,
): Promise<Result<Opportunity | null>> {
  return query<Opportunity | null>(() =>
    supabase
      .from("opportunities")
      .select("*")
      .eq("tenant_id", tenantId)
      .eq("id", opportunityId)
      .maybeSingle<Opportunity>(),
  );
}

export async function listContactOpportunities(
  supabase: SupabaseClient,
  tenantId: string,
  contactId: string,
): Promise<Result<Array<Opportunity & { pipeline_name: string; stage_name: string }>>> {
  const opportunities = await query<Array<Opportunity & { pipeline: { name: string }; stage: { name: string } }>>(
    () =>
      supabase
        .from("opportunities")
        .select("*, pipeline:pipelines(name), stage:pipeline_stages(name)")
        .eq("tenant_id", tenantId)
        .eq("contact_id", contactId)
        .is("archived_at", null)
        .order("updated_at", { ascending: false }),
  );
  if (!opportunities.ok) return opportunities;

  return {
    ok: true,
    data: opportunities.data.map((row) => ({
      ...row,
      pipeline_name: row.pipeline?.name ?? "",
      stage_name: row.stage?.name ?? "",
    })),
  };
}

export type NewOpportunity = {
  pipelineId: string;
  stageId: string;
  contactId: string;
  title: string;
  tags?: string[];
  expectedCloseDate?: string | null;
  notes?: string | null;
  value?: OpportunityValueInput;
};

export async function createOpportunity(
  supabase: SupabaseClient,
  tenantId: string,
  input: NewOpportunity,
  tenantCurrency: string | null,
): Promise<Result<Opportunity>> {
  const position = await nextPosition(supabase, input.pipelineId, input.stageId);
  if (!position.ok) return position;

  const value = valueFields(input.value ?? { amount: null, currency: null }, tenantCurrency);

  return query<Opportunity>(async () => {
    const { data, error } = await supabase
      .from("opportunities")
      .insert({
        tenant_id: tenantId,
        pipeline_id: input.pipelineId,
        stage_id: input.stageId,
        contact_id: input.contactId,
        next_action: "Review this lead",
        title: input.title,
        tags: input.tags ?? [],
        expected_close_date: input.expectedCloseDate ?? null,
        notes: input.notes ?? null,
        position: position.data,
        ...value,
      })
      .select("*")
      .single<Opportunity>();

    if (!error) {
      await supabase
        .from("contacts")
        .update({ last_activity_at: new Date().toISOString() })
        .eq("tenant_id", tenantId)
        .eq("id", input.contactId);
    }

    return { data, error };
  });
}

export type OpportunityPatch = {
  title?: string;
  stageId?: string;
  contactId?: string;
  tags?: string[];
  expectedCloseDate?: string | null;
  notes?: string | null;
  value?: OpportunityValueInput;
};

export async function updateOpportunity(
  supabase: SupabaseClient,
  tenantId: string,
  opportunityId: string,
  patch: OpportunityPatch,
  tenantCurrency: string | null,
): Promise<Result<Opportunity>> {
  const write: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.title !== undefined) write.title = patch.title;
  if (patch.stageId !== undefined) write.stage_id = patch.stageId;
  if (patch.contactId !== undefined) write.contact_id = patch.contactId;
  if (patch.tags !== undefined) write.tags = patch.tags;
  if (patch.expectedCloseDate !== undefined) write.expected_close_date = patch.expectedCloseDate;
  if (patch.notes !== undefined) write.notes = patch.notes;
  if (patch.value !== undefined) {
    Object.assign(write, valueFields(patch.value, tenantCurrency));
  }

  return query<Opportunity>(() =>
    supabase
      .from("opportunities")
      .update(write)
      .eq("tenant_id", tenantId)
      .eq("id", opportunityId)
      .select("*")
      .single<Opportunity>(),
  );
}

export async function moveOpportunity(
  supabase: SupabaseClient,
  tenantId: string,
  opportunityId: string,
  stageId: string,
  position?: number,
): Promise<Result<Opportunity>> {
  const write: Record<string, unknown> = {
    stage_id: stageId,
    updated_at: new Date().toISOString(),
  };
  if (position !== undefined) write.position = position;

  return query<Opportunity>(async () => {
    const { data, error } = await supabase
      .from("opportunities")
      .update(write)
      .eq("tenant_id", tenantId)
      .eq("id", opportunityId)
      .select("*")
      .single<Opportunity>();

    if (!error && data) {
      await supabase
        .from("contacts")
        .update({ last_activity_at: new Date().toISOString() })
        .eq("tenant_id", tenantId)
        .eq("id", data.contact_id);
    }

    return { data, error };
  });
}

export async function setOpportunityArchived(
  supabase: SupabaseClient,
  tenantId: string,
  opportunityId: string,
  archived: boolean,
): Promise<Result<Opportunity>> {
  return query<Opportunity>(() =>
    supabase
      .from("opportunities")
      .update({ archived_at: archived ? new Date().toISOString() : null })
      .eq("tenant_id", tenantId)
      .eq("id", opportunityId)
      .select("*")
      .single<Opportunity>(),
  );
}

export async function deleteOpportunity(
  supabase: SupabaseClient,
  tenantId: string,
  opportunityId: string,
): Promise<Result<null>> {
  return query<null>(async () => {
    const { error } = await supabase
      .from("opportunities")
      .delete()
      .eq("tenant_id", tenantId)
      .eq("id", opportunityId)
      .not("archived_at", "is", null);
    return { data: null, error };
  });
}
