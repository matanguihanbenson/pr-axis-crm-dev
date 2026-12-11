import type { Metadata } from "next";
import { followUpAssignees } from "@/lib/db/follow-up";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageHeader } from "@/components/shared/PageHeader";
import { PipelineView } from "@/components/client/PipelineView";
import { parseSort } from "@/components/shared/DataTable";
import { can } from "@/lib/auth/roles";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession, getEnabledModuleIds } from "@/lib/auth/session";
import { listCompanies } from "@/lib/db/companies";
import { listContacts } from "@/lib/db/contacts";
import { pickUpLaterLeads } from "@/lib/db/leads";
import { listOpportunityCards } from "@/lib/db/opportunities";
import {
  getTenantCurrency,
  listPipelines,
  listStagesForPipeline,
  listStagesForPipelines,
} from "@/lib/db/pipeline";
import type { OpportunityCard, PipelineStage } from "@/lib/db/types";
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
  await pickUpLaterLeads(supabase, tenantId);
  const [members,pipelines, allPipelines, contacts, companies, currency, enabledModules] = await Promise.all([
    followUpAssignees(supabase),
    listPipelines(supabase, tenantId),
    listPipelines(supabase, tenantId, { includeArchived: true }),
    listContacts(supabase, tenantId),
    listCompanies(supabase, tenantId, { includeArchived: true }),
    getTenantCurrency(supabase, tenantId),
    getEnabledModuleIds(tenantId),
  ]);

  if (!pipelines.ok) return <ErrorBox error={pipelines.error} showCode={role === "praxis_admin"} />;
  if (!allPipelines.ok) return <ErrorBox error={allPipelines.error} showCode={role === "praxis_admin"} />;
  if (!contacts.ok) return <ErrorBox error={contacts.error} showCode={role === "praxis_admin"} />;
  if (!companies.ok) return <ErrorBox error={companies.error} showCode={role === "praxis_admin"} />;

  const live = pipelines.data;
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
  const stageTotals: Record<string, number> = {};
  const tenantCurrency = currency.ok ? currency.data : null;
  for (const card of filtered) {
    if (card.value_amount == null || !tenantCurrency || card.value_currency_code !== tenantCurrency) {
      continue;
    }
    stageTotals[card.stage_id] = (stageTotals[card.stage_id] ?? 0) + card.value_amount;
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
      />

      <PipelineView
        members={members.ok ? members.data : []}
        userId={session.data.userId}
        pipelines={live}
        archivedPipelines={allPipelines.data.filter((row) => row.archived_at !== null)}
        pipeline={pipeline}
        stages={stages.data}
        cards={filtered}
        contacts={contacts.data.map((contact) => ({
          id: contact.id,
          name: contact.name,
          phone: contact.phone,
          company_id: contact.company_id,
        }))}
        companies={companies.data.filter((company) => company.archived_at === null)}
        currency={tenantCurrency}
        canManage={can(role, "settings.write")}
        canClose={can(role, "contacts.write")}
        tab={tab}
        filters={filters}
        stageTotals={stageTotals}
        maxPipelines={enabledModules.includes("extra_pipeline") ? 6 : 1}
        allTags={allTags}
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
