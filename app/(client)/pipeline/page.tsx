import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { followUpAssignees } from "@/lib/db/follow-up";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageHeader } from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/Button";
import { PipelineView } from "@/components/client/PipelineView";
import { PipelineClosedDeals } from "@/components/client/pipeline/PipelineClosedDeals";
import { parseSort } from "@/components/shared/DataTable";
import { can } from "@/lib/auth/roles";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession, getEnabledModuleIds } from "@/lib/auth/session";
import { pickUpLaterLeads } from "@/lib/db/leads";
import { listOpportunityCards } from "@/lib/db/opportunities";
import { getPipelineWonSummary, listArchivedDeals } from "@/lib/db/opportunity-archive";
import { reportRange } from "@/lib/db/reports";
import { listFieldDefs, readFieldValuesForRecords } from "@/lib/db/custom-fields";
import { openPipelineCards, pipelineTags } from "@/lib/db/opportunities-board";
import {
  getTenantCurrency,
  listPipelines,
  listStagesForPipeline,
  listStagesForPipelines,
} from "@/lib/db/pipeline";
import { dateInZone } from "@/lib/booking";
import { parsePipelineReportQuery } from "@/lib/report-links";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Pipeline" };

type Tab = "board" | "list";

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
  const reportQuery = parsePipelineReportQuery({
    range: single("range"),
    outcome: single("outcome"),
  });
  if (reportQuery) {
    if (!can(role, "settings.write")) notFound();
    const timeZone = tenant.timezone ?? "UTC";
    const today = dateInZone(new Date(), timeZone);
    const range = reportRange(reportQuery.key, today, timeZone);
    const page = Math.max(1, Number.parseInt(single("page"), 10) || 1);
    const archived = await listArchivedDeals(supabase, tenant.id, {
      limit: 50,
      offset: (page - 1) * 50,
      lifecycle: reportQuery.outcome,
      archivedFrom: range.startIso,
      archivedBefore: range.endIso,
    });
    if (!archived.ok) {
      return <ErrorBox error={archived.error} showCode={role === "praxis_admin"} />;
    }
    return (
      <PipelineClosedDeals
        rows={archived.data.rows}
        total={archived.data.total}
        page={page}
        pageCount={Math.max(1, Math.ceil(archived.data.total / 50))}
        outcome={reportQuery.outcome}
        rangeSlug={reportQuery.slug}
        rangeTitle={range.title}
        timeZone={timeZone}
        currency={tenant.currency_code ?? null}
      />
    );
  }
  const tab: Tab = single("tab") === "list" ? "list" : "board";
  const filters = {
    q: single("q"),
    source: single("source"),
    tag: single("tag"),
    stage: single("stage"),
    activity: single("activity"),
    owner: single("owner"),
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

  const timeZone = tenant.timezone ?? "UTC";
  const today = dateInZone(new Date(), timeZone);
  const monthRange = reportRange("this_month", today, timeZone);
  const tenantCurrency = currency.ok ? currency.data : null;
  const [stages, cards, allStages, wonThisMonth] = await Promise.all([
    listStagesForPipeline(supabase, pipeline.id),
    listOpportunityCards(supabase, pipeline.id, { openLeadsOnly: true }),
    listStagesForPipelines(supabase, live.map((row) => row.id)),
    getPipelineWonSummary(supabase, tenantId, pipeline.id, monthRange, tenantCurrency),
  ]);
  if (!stages.ok) return <ErrorBox error={stages.error} showCode={role === "praxis_admin"} />;
  if (!cards.ok) return <ErrorBox error={cards.error} showCode={role === "praxis_admin"} />;
  if (!allStages.ok) return <ErrorBox error={allStages.error} showCode={role === "praxis_admin"} />;
  if (!wonThisMonth.ok) return <ErrorBox error={wonThisMonth.error} showCode={role === "praxis_admin"} />;

  const openCards = openPipelineCards(cards.data, stages.data);
  const allTags = pipelineTags(cards.data);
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
    openCards.map((card) => card.id),
  );
  if (!dealFieldValues.ok) {
    return <ErrorBox error={dealFieldValues.error} showCode={role === "praxis_admin"} />;
  }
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
        cards={openCards}
        wonThisMonth={wonThisMonth.data}
        currency={tenantCurrency}
        canManage={can(role, "settings.write")}
        canClose={can(role, "contacts.write")}
        tab={tab}
        filters={filters}
        maxPipelines={enabledModules.includes("extra_pipeline") ? 6 : 1}
        allTags={allTags}
        dealFields={dealFields.data.active}
        dealFieldValues={dealFieldValues.data}
        sort={sort}
        today={today}
        stagesByPipeline={Object.fromEntries(
          live.map((row) => [row.id, allStages.data.filter((stage) => stage.pipeline_id === row.id)]),
        )}
        initialCreateOpen={single("new") === "1"}
      />
    </>
  );
}
