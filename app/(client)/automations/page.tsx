import type { Metadata } from "next";
import { Workflow } from "lucide-react";
import { AutomationsWorkspace } from "@/components/client/automations/AutomationsWorkspace";
import { ClientPageFailure } from "@/components/shared/ClientFailure";
import { PageHeader } from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import {
  listAutomationRunLogRows,
  listAutomationStageChoices,
  listAutomations,
} from "@/lib/db/automations";
import { allowedAutomationTemplates } from "@/lib/automations";
import {
  AUTOMATION_RUN_LOG_MAX_PAGE,
  AUTOMATION_RUN_LOG_PAGE_SIZE,
  buildAutomationRunLog,
  type AutomationRunLogEntry,
} from "@/lib/automation-run-log";
import { listEmailTemplates } from "@/lib/db/email-templates";
import { readPlanLimitState } from "@/lib/db/limits";
import { checkFeature } from "@/lib/limits";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Automations" };

export default async function AutomationsPage({
  searchParams,
}: {
  searchParams: Promise<{ new?: string; log?: string | string[] }>;
}) {
  const session = await getClientSession();
  if (!session.ok) return <ClientPageFailure error={session.error} />;
  const { tenant, role } = session.data;
  await requireFeatureEnabled(tenant.id, "automations", "automations");
  const workflowsLink =
    role === "client_admin" ? (
      <Button
        href="/workflows"
        variant="secondary"
        size="sm"
        icon={<Workflow aria-hidden className="size-4" />}
        className="min-h-11"
      >
        Workflows
      </Button>
    ) : undefined;

  const supabase = await getServerSupabase();
  if (!supabase) return <ClientPageFailure error={{ code: "CRM_CONFIG_MISSING" }} />;

  const planState = await readPlanLimitState(supabase, tenant.id);
  if (!planState.ok) {
    return (
      <ClientPageFailure error={planState.error} tenantId={tenant.id} module="automations" />
    );
  }
  const automationsFeature = checkFeature(planState.data, "automations");
  if (!automationsFeature.allowed) {
    return (
      <>
        <PageHeader
          title="Automations"
          description="Send a saved template email or add a note when a trigger happens."
          actions={workflowsLink}
        />
        <Card>
          <CardBody>
            <p role="alert" className="text-sm text-muted">
              {automationsFeature.refusal}
            </p>
          </CardBody>
        </Card>
      </>
    );
  }
  const automationTemplates = allowedAutomationTemplates({
    automations: automationsFeature.allowed,
  });

  const params = await searchParams;
  const logRaw = Array.isArray(params.log) ? params.log[0] : params.log;
  const runLogPage = Math.min(
    AUTOMATION_RUN_LOG_MAX_PAGE,
    Math.max(1, Number.parseInt(logRaw ?? "1", 10) || 1),
  );
  const runLogLimit = runLogPage * AUTOMATION_RUN_LOG_PAGE_SIZE;
  const [automations, templates, runRows, stages] = await Promise.all([
    listAutomations(supabase, tenant.id),
    listEmailTemplates(supabase, tenant.id),
    listAutomationRunLogRows(supabase, tenant.id, runLogLimit),
    listAutomationStageChoices(supabase, tenant.id),
  ]);
  if (!automations.ok) {
    return (
      <ClientPageFailure
        error={automations.error}
        tenantId={tenant.id}
        module="automations"
      />
    );
  }
  if (!templates.ok) {
    return (
      <ClientPageFailure error={templates.error} tenantId={tenant.id} module="automations" />
    );
  }
  if (!runRows.ok) {
    return (
      <ClientPageFailure error={runRows.error} tenantId={tenant.id} module="automations" />
    );
  }
  if (!stages.ok) {
    return (
      <ClientPageFailure error={stages.error} tenantId={tenant.id} module="automations" />
    );
  }

  const templateNames = Object.fromEntries(
    templates.data.map((template) => [template.id, template.name]),
  );
  const templateChoices = templates.data.map((template) => ({
    id: template.id,
    name: template.name,
  }));
  const canWrite = can(role, "settings.write");
  const timeZone = tenant.timezone ?? "UTC";
  const runLog = buildAutomationRunLog({
    rows: runRows.data,
    automationNames: Object.fromEntries(
      automations.data.map((automation) => [automation.id, automation.name]),
    ),
    templateNames,
    timeZone,
    limit: runLogLimit,
  });

  const latestRunResults = await Promise.all(
    automations.data.map(async (automation) => ({
      automation,
      rows: await listAutomationRunLogRows(supabase, tenant.id, 1, automation.id),
    })),
  );
  const failedLatestRun = latestRunResults.find((item) => !item.rows.ok);
  if (failedLatestRun && !failedLatestRun.rows.ok) {
    return (
      <ClientPageFailure
        error={failedLatestRun.rows.error}
        tenantId={tenant.id}
        module="automations"
      />
    );
  }
  const lastRuns: Record<string, AutomationRunLogEntry | null> = Object.fromEntries(
    latestRunResults.map(({ automation, rows }) => {
      if (!rows.ok) return [automation.id, null];
      const latest = buildAutomationRunLog({
        rows: rows.data,
        automationNames: { [automation.id]: automation.name },
        templateNames,
        timeZone,
        limit: 1,
      });
      return [automation.id, latest.entries[0] ?? null];
    }),
  );

  return (
    <>
      <PageHeader
        title="Automations"
        description="Send a saved template email or add a note when a trigger happens."
        actions={workflowsLink}
        info={
          <span className="sr-only">
            Automations run in this app when their chosen trigger happens.
          </span>
        }
      />
      <AutomationsWorkspace
        automations={automations.data}
        stages={stages.data}
        templates={templateChoices}
        templateNames={templateNames}
        automationTemplates={automationTemplates}
        canWrite={canWrite}
        initialCreateOpen={params.new === "1" && canWrite}
        runLog={runLog.entries}
        runLogHasMore={runLog.hasMore}
        runLogPage={runLogPage}
        lastRuns={lastRuns}
        timeZone={timeZone}
      />
    </>
  );
}
