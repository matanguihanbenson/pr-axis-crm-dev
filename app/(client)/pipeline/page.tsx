import type { Metadata } from "next";
import { followUpAssignees } from "@/lib/db/follow-up";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageHeader } from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/Button";
import { PipelineView } from "@/components/client/PipelineView";
import { parseSort } from "@/components/shared/DataTable";
import { can } from "@/lib/auth/roles";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession, getEnabledModuleIds } from "@/lib/auth/session";
import { pickUpLaterLeads } from "@/lib/db/leads";
import { listOpportunityCards } from "@/lib/db/opportunities";
import { listFieldDefs, readFieldValuesForRecords } from "@/lib/db/custom-fields";
import { boardSummary } from "@/lib/db/opportunities-board";
import {
  getTenantCurrency,
  listPipelines,
  listStagesForPipeline,
  listStagesForPipelines,
} from "@/lib/db/pipeline";
import type { OpportunityCard, PipelineStage } from "@/lib/db/types";
import { dateInZone } from "@/lib/booking";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Pipeline" };

type Tab = "board" | "list";

const NEEDS_ATTENTION_MS = 7 * 24 * 60 * 60 * 1000;

export default async function PipelinePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getClientSession();
  if (!session.ok) return <ErrorBox error={session.error} />;

  const { tenant, role } = session.data;
  await requireFeatureEnabled(tenant.id, "core_crm", "pipeline");
  const supabase = await getServerSupabase();
  if (!supabase) {
    return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} showCode={role === "praxis_admin"} />;
  }

  const query = await searchParams;
  const single = (key: string) => {
    const value = query[key];
    return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
  };
  const tab: Tab = single("tab") === "list" ? "list" : "board";
  const filters = {
    q: single("q"),
    source: single("source"),
    tag: single("tag"),
    stage: single("stage"),
    activity: single("activity"),
  };

  const tenantId = tenant.id;
  // A "later" lead becomes a lead again before the board reads its cards, and
  // the reads around it do not depend on that write, so they share a round trip.
  const laterLeads = pickUpLaterLeads(supabase, tenantId);
  const [members, allPipelines, currency, enabledModules] = await Promise.all([
    followUpAssignees(supabase),
    listPipelines(supabase, tenantId, { includeArchived: true }),
    getTenantCurrency(supabase, tenantId),
    getEnabledModuleIds(tenantId),
  ]);
  await laterLeads;

  if (!allPipelines.ok) return <ErrorBox error={allPipelines.error} showCode={role === "praxis_admin"} />;

  const live = allPipelines.data.filter((row) => row.archived_at === null);
  const pipeline =
    live.find((row) => row.id === single("pipeline")) ??
    live.find((row) => row.is_default) ??
    live[0];

  if (!pipeline) {
    return (
      <>
        <PageHeader title="Pipeline" description="A board needs its first pipeline." />
        <ErrorBox error={{ code: "CRM_VALIDATION_FAILED" }} showCode={role === "praxis_admin"} />
      </>
    );
  }

  const [stages, cards, allStages] = await Promise.all([
    listStagesForPipeline(supabase, pipeline.id),
    listOpportunityCards(supabase, pipeline.id, { openLeadsOnly: true }),
    listStagesForPipelines(supabase, live.map((row) => row.id)),
  ]);
  if (!stages.ok) return <ErrorBox error={stages.error} showCode={role === "praxis_admin"} />;
  if (!cards.ok) return <ErrorBox error={cards.error} showCode={role === "praxis_admin"} />;
  if (!allStages.ok) return <ErrorBox error={allStages.error} showCode={role === "praxis_admin"} />;

  const closeStages = new Set(stages.data.filter(stage => stage.is_won || stage.is_lost).map(stage => stage.id));
  const filtered = cards.data.filter((card) => !closeStages.has(card.stage_id) && matches(card, filters));
  const allTags = [...new Set(cards.data.flatMap((card) => card.tags))].sort((a, b) =>
    a.localeCompare(b),
  );
  const sort = parseSort(
    { sort: single("sort"), dir: single("dir") },
    { key: "created", direction: "desc" },
  );
  const dealFields = await listFieldDefs(supabase, tenantId, "deal");
  if (!dealFields.ok) return <ErrorBox error={dealFields.error} showCode={role === "praxis_admin"} />;
  const dealFieldValues = await readFieldValuesForRecords(
    supabase,
    tenantId,
    dealFields.data.active.map((field) => field.id),
    filtered.map((card) => card.id),
  );
  if (!dealFieldValues.ok) {
    return <ErrorBox error={dealFieldValues.error} showCode={role === "praxis_admin"} />;
  }
  const tenantCurrency = currency.ok ? currency.data : null;
  const summary = boardSummary(filtered, stages.data, {
    today: dateInZone(new Date(), tenant.timezone ?? "UTC"),
    currency: tenantCurrency,
  });

  return (
    <>
      <PageHeader
        title="Pipeline"
        description="Every card is a deal. Drag a card forward, or open it to change its stage."
        info={
          <InfoPopover
            title="Pipeline"
            label="Pipeline"
            body="Each column is a stage in your process, and a card is one deal linked to a contact. A contact may belong to a company, so a card can show the deal, the business, and the person. Drag a card to move it, or open it to change its stage, value, and dates."
          />
        }
        actions={
          can(role, "settings.write") ? (
            <Button href="/pipeline/archive" variant="secondary" size="sm">
              Archived deals
            </Button>
          ) : undefined
        }
      />

      <PipelineView
        members={members.ok ? members.data : []}
        userId={session.data.userId}
        pipelines={live}
        archivedPipelines={allPipelines.data.filter((row) => row.archived_at !== null)}
        pipeline={pipeline}
        stages={stages.data}
        cards={filtered}
        currency={tenantCurrency}
        canManage={can(role, "settings.write")}
        canClose={can(role, "contacts.write")}
        tab={tab}
        filters={filters}
        summary={summary}
        maxPipelines={enabledModules.includes("extra_pipeline") ? 6 : 1}
        allTags={allTags}
        dealFields={dealFields.data.active}
        dealFieldValues={dealFieldValues.data}
        sort={sort}
        sortParams={query}
        stagesByPipeline={Object.fromEntries(
          live.map((row) => [row.id, allStages.data.filter((stage) => stage.pipeline_id === row.id)]),
        )}
      />
    </>
  );
}

function matches(card: OpportunityCard, filters: {
  q: string;
  source: string;
  tag: string;
  stage: string;
  activity: string;
}) {
  const q = filters.q.trim().toLowerCase();
  if (q) {
    const haystack = [
      card.title,
      card.contact.name,
      card.contact.company?.name ?? "",
      card.contact.phone ?? "",
      card.contact.email ?? "",
    ]
      .join(" ")
      .toLowerCase();
    if (!haystack.includes(q)) return false;
  }
  if (filters.source && card.contact.source !== filters.source) return false;
  if (filters.tag && !card.tags.some((tag) => tag.toLowerCase() === filters.tag.toLowerCase())) {
    return false;
  }
  if (filters.stage && card.stage_id !== filters.stage) return false;

  if (filters.activity) {
    const activity = card.contact.last_activity_at
      ? new Date(card.contact.last_activity_at).getTime()
      : 0;
    const needs = !activity || Date.now() - activity > NEEDS_ATTENTION_MS;
    if (filters.activity === "needs" && !needs) return false;
    if (filters.activity === "recent" && needs) return false;
  }

  return true;
}
