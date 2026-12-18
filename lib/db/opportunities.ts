import type { SupabaseClient } from "@supabase/supabase-js";
import { fireAutomationTrigger } from "@/lib/automations-hooks";
import { AppError } from "@/lib/errors";
import { mapSqlAuditFailure } from "./audit";
import type { Opportunity, OpportunityCard, OpportunityContact } from "./types";
import { valueFields, type OpportunityValueInput } from "@/lib/pipeline-value";
import { DEFAULT_NEXT_ACTION, quietDaysLast } from "@/components/client/pipeline/deal-labels";
import { escapeOrValue } from "@/lib/utils/postgrest";
import { readActivityPage } from "./contacts";
import { followUpAssignees } from "./follow-up";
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
      .is("contact.deleted_at", null)
      .is("archived_at", null)
      .is("deleted_at", null);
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
        .is("deleted_at", null)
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

/** The open deals a picker offers, newest first, held to this business. */
export function listDealChoices(
  supabase: SupabaseClient,
  tenantId: string,
  search: string,
) {
  return query<Array<{ id: string; title: string }>>(() => {
    let request = supabase
      .from("opportunities")
      .select("id,title")
      .eq("tenant_id", tenantId)
      .is("closed_at", null)
      .is("archived_at", null)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false })
      .order("id")
      .limit(50);
    if (search.trim()) request = request.ilike("title", `%${escapeOrValue(search.trim())}%`);
    return request;
  });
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
        title: input.title,
        next_action: DEFAULT_NEXT_ACTION,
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

export const DEAL_LINKED_EMPTY = {
  contact: "No contact linked.",
  company: "No company linked.",
  quotes: "No quotes linked yet.",
  invoices: "No invoices linked yet.",
  stageHistory: "No stage changes yet.",
} as const;

export const DEAL_EMPTY = {
  value: "No value is set on this deal.",
  closeDate: "No expected close date is set.",
  dueDate: "No due date is set.",
  owner: "No one is assigned this next step.",
  notes: "No note has been saved for this deal.",
  tags: "No tag is set on this deal.",
  company: DEAL_LINKED_EMPTY.company,
  lastActivity: "No activity has been recorded for this deal.",
} as const;

export type DealActivityLine = {
  key: string;
  at: string;
  kind: "deal" | "message" | "appointment";
  text: string;
};

export type DealPage = {
  deal: Opportunity;
  assignees: Array<{ id: string; label: string }>;
  stage: { id: string; name: string };
  pipeline: { id: string; name: string } | null;
  contact:
    | (Omit<OpportunityContact, "company"> & {
        company: { id: string; name: string; logo_url: string | null } | null;
      })
    | null;
  owner: string | null;
  quietDays: number | null;
  activity: DealActivityLine[];
};

const DEAL_SELECT =
  "*, contact:contacts(id,name,phone,email,source,last_activity_at,replied,booked,no_show,job_done,review_left,deleted_at,company:companies(id,name,logo_url)), stage:pipeline_stages(id,name), pipeline:pipelines(id,name)";

const DEAL_ACTIVITY_LIMIT = 12;

/** The activity list holds one line per event, so a body is flattened and cut. */
function oneLine(text: string, limit = 80): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length <= limit ? flat : `${flat.slice(0, limit - 1).trimEnd()}…`;
}

/** The activity page titles a booking by its status; these are the words here. */
function bookingWords(title: string): string {
  if (title.includes("cancelled")) return "Booking cancelled";
  if (title.includes("no show")) return "Booking marked no show";
  return "Booking made";
}

/**
 * The deal and everything the app already holds about it, in three reads: the
 * row with its person and company, the tenant's members for the owner's name,
 * and one activity page for the company (or the person when there is none).
 * The tenant filter is on the deal read, so another business's id reads nothing.
 */
export async function getDealPage(
  supabase: SupabaseClient,
  tenantId: string,
  dealId: string,
  enabledModuleIds: readonly string[],
  now = new Date(),
): Promise<Result<DealPage | null>> {
  const [deal, members] = await Promise.all([
    query<Opportunity & {
      contact: DealPage["contact"];
      stage: { id: string; name: string } | null;
      pipeline: { id: string; name: string } | null;
    } | null>(() =>
      supabase
        .from("opportunities")
        .select(DEAL_SELECT)
        .eq("tenant_id", tenantId)
        .eq("id", dealId)
        .maybeSingle(),
    ),
    followUpAssignees(supabase),
  ]);
  if (!deal.ok) return deal;
  if (!deal.data) return { ok: true, data: null };
  if (!members.ok) return members;

  const row = deal.data;
  const activityItems = row.contact
    ? await (async () => {
        const scope = row.contact!.company
          ? { companyId: row.contact!.company.id }
          : { contactId: row.contact!.id };
        const timeline = await readActivityPage(supabase, tenantId, scope, enabledModuleIds);
        return timeline;
      })()
    : ({ ok: true as const, data: { items: [] } } as const);
  if (!activityItems.ok) return activityItems;

  const lines: DealActivityLine[] = [
    { key: `created-${row.id}`, at: row.created_at, kind: "deal", text: "Deal created" },
  ];
  if (row.notes) {
    lines.push({ key: `note-${row.id}`, at: row.updated_at, kind: "deal", text: "Note saved" });
  }
  for (const item of activityItems.data.items) {
    if (item.kind === "message") {
      lines.push({
        key: `message-${item.id}`,
        at: item.at,
        kind: "message",
        text: `${item.title}: ${oneLine(item.description)}`,
      });
    } else if (item.kind === "appointment") {
      lines.push({
        key: `booking-${item.id}`,
        at: item.at,
        kind: "appointment",
        text: `${bookingWords(item.title)}${item.description ? `: ${oneLine(item.description, 60)}` : ""}`,
      });
    }
  }

  return {
    ok: true,
    data: {
      deal: row,
      assignees: members.data,
      stage: { id: row.stage_id, name: row.stage?.name ?? "Not recorded" },
      pipeline: row.pipeline,
      contact: row.contact,
      owner: row.action_owner
        ? (members.data.find((member) => member.id === row.action_owner)?.label ?? null)
        : null,
      quietDays: quietDaysLast(row.contact?.last_activity_at ?? null, now),
      activity: lines
        .toSorted((left, right) => right.at.localeCompare(left.at))
        .slice(0, DEAL_ACTIVITY_LIMIT),
    },
  };
}

/** The one sentence each empty block says, and null where the block has a value. */
export function dealEmpties(page: DealPage) {
  const { deal } = page;
  return {
    value: deal.value_amount == null ? DEAL_EMPTY.value : null,
    closeDate: deal.expected_close_date ? null : DEAL_EMPTY.closeDate,
    dueDate: deal.action_due ? null : DEAL_EMPTY.dueDate,
    owner: page.owner ? null : DEAL_EMPTY.owner,
    notes: deal.notes ? null : DEAL_EMPTY.notes,
    tags: deal.tags.length > 0 ? null : DEAL_EMPTY.tags,
    company: page.contact?.company ? null : DEAL_EMPTY.company,
    lastActivity: page.contact?.last_activity_at ? null : DEAL_EMPTY.lastActivity,
  };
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

  let previousStageId: string | null = null;
  if (patch.stageId !== undefined) {
    const previous = await query<{ stage_id: string } | null>(() =>
      supabase
        .from("opportunities")
        .select("stage_id")
        .eq("tenant_id", tenantId)
        .eq("id", opportunityId)
        .maybeSingle<{ stage_id: string }>(),
    );
    if (!previous.ok) return previous;
    previousStageId = previous.data?.stage_id ?? null;
  }

  const result = await query<Opportunity>(() =>
    supabase
      .from("opportunities")
      .update(write)
      .eq("tenant_id", tenantId)
      .eq("id", opportunityId)
      .select("*")
      .single<Opportunity>(),
  );
  if (
    result.ok &&
    patch.stageId !== undefined &&
    previousStageId !== null &&
    previousStageId !== patch.stageId
  ) {
    await fireAutomationTrigger({
      tenantId,
      triggerType: "deal_stage_changed",
      sourceRecordId: result.data.id,
      contactId: result.data.contact_id,
      stageId: patch.stageId,
    });
  }
  return result;
}

export async function setOpportunityArchived(
  supabase: SupabaseClient,
  tenantId: string,
  opportunityId: string,
  archived: boolean,
): Promise<Result<Opportunity>> {
  const result = await query<Opportunity>(() =>
    supabase
      .rpc("set_tenant_opportunity_archived", {
        p_opportunity_id: opportunityId,
        p_archived: archived,
      })
      .single<Opportunity>(),
    "CRM_PIPELINE_SAVE_FAILED",
  );
  const mapped = result.ok ? result : { ok: false as const, error: opportunityFunctionError(result.error) };
  return mapSqlAuditFailure(mapped, tenantId, "pipeline");
}

export async function setOpportunityDeleted(
  supabase: SupabaseClient,
  tenantId: string,
  opportunityId: string,
  deleted: boolean,
): Promise<Result<Opportunity>> {
  const result = await query<Opportunity>(() =>
    supabase
      .rpc("set_tenant_opportunity_deleted", {
        p_opportunity_id: opportunityId,
        p_deleted: deleted,
      })
      .single<Opportunity>(),
    "CRM_PIPELINE_SAVE_FAILED",
  );
  const mapped = result.ok ? result : { ok: false as const, error: opportunityFunctionError(result.error) };
  return mapSqlAuditFailure(mapped, tenantId, "pipeline");
}

function opportunityFunctionError(error: AppError): AppError {
  const thrown = typeof error.detail.thrown === "string" ? error.detail.thrown : "";
  if (thrown.includes("CRM_OPPORTUNITY_NOT_FOUND")) {
    return new AppError("CRM_CONTACT_NOT_FOUND", { detail: error.detail });
  }
  if (thrown.includes("CRM_UNAUTHORIZED")) {
    return new AppError("CRM_UNAUTHORIZED", { detail: error.detail });
  }
  return error;
}

export async function moveOpportunity(
  supabase: SupabaseClient,
  tenantId: string,
  opportunityId: string,
  stageId: string,
  position?: number,
): Promise<Result<Opportunity>> {
  const previous = await query<{ stage_id: string } | null>(() =>
    supabase
      .from("opportunities")
      .select("stage_id")
      .eq("tenant_id", tenantId)
      .eq("id", opportunityId)
      .maybeSingle<{ stage_id: string }>(),
  );
  if (!previous.ok) return previous;

  const write: Record<string, unknown> = {
    stage_id: stageId,
    updated_at: new Date().toISOString(),
  };
  if (position !== undefined) write.position = position;

  const result = await query<Opportunity>(async () => {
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
  if (
    result.ok &&
    previous.data &&
    previous.data.stage_id !== stageId &&
    result.data.contact_id
  ) {
    await fireAutomationTrigger({
      tenantId,
      triggerType: "deal_stage_changed",
      sourceRecordId: result.data.id,
      contactId: result.data.contact_id,
      stageId,
    });
  }
  return result;
}
