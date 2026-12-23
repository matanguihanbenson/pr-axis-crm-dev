import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AlertTriangle, Workflow } from "lucide-react";
import { WorkflowCard } from "@/components/client/workflows/WorkflowCard";
import { WorkflowRecentRuns } from "@/components/client/workflows/WorkflowRecentRuns";
import { WorkflowsSwitch } from "@/components/client/workflows/WorkflowsSwitch";
import { ClientPageFailure } from "@/components/shared/ClientFailure";
import { EmptyState } from "@/components/shared/EmptyState";
import { PageHeader } from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession } from "@/lib/auth/session";
import { readPlanLimitState } from "@/lib/db/limits";
import { readWorkflowOverview } from "@/lib/db/workflows";
import { checkFeature } from "@/lib/limits";
import { platformFromAddress } from "@/lib/mail/test-message";
import { getServerSupabase } from "@/lib/supabase/server";
import {
  RECENT_WORKFLOW_RUN_LIMIT,
  WORKFLOWS,
  WORKFLOW_COPY,
  buildRecentWorkflowRuns,
  buildWorkflowCards,
} from "@/lib/workflows";

export const metadata: Metadata = { title: "Workflows" };

export default async function WorkflowsPage() {
  const session = await getClientSession();
  if (!session.ok) return <ClientPageFailure error={session.error} />;
  const { tenant, role } = session.data;

  // This screen and its switch belong to the business owner only.
  if (role !== "client_admin") notFound();
  await requireFeatureEnabled(tenant.id, "automations", "automations");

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
          title={WORKFLOW_COPY.pageTitle}
          description={WORKFLOW_COPY.pageDescription}
          backHref="/automations"
        />
        <Card>
          <CardBody>
            <EmptyState
              headingLevel={2}
              icon={Workflow}
              title={WORKFLOW_COPY.noPlanTitle}
              description={`${automationsFeature.refusal} ${WORKFLOW_COPY.noPlanBody}`}
              action={
                <Button href="/settings/plan" variant="secondary" size="sm" className="min-h-11">
                  See plans
                </Button>
              }
            />
          </CardBody>
        </Card>
      </>
    );
  }

  const overview = await readWorkflowOverview(supabase, tenant.id, RECENT_WORKFLOW_RUN_LIMIT);
  if (!overview.ok) {
    return (
      <ClientPageFailure error={overview.error} tenantId={tenant.id} module="automations" />
    );
  }

  const paused = tenant.workflows_paused === true;
  const mailReady = platformFromAddress() !== null;
  const timeZone = tenant.timezone ?? "UTC";
  const cards = buildWorkflowCards(overview.data.latestRuns, paused, tenant.workflow_switches);
  const recentRuns = buildRecentWorkflowRuns(
    overview.data.recentRuns,
    RECENT_WORKFLOW_RUN_LIMIT,
  );

  return (
    <div className="min-w-0 space-y-4 pb-8">
      <PageHeader
        title={WORKFLOW_COPY.pageTitle}
        description={WORKFLOW_COPY.pageDescription}
        backHref="/automations"
      />

      {paused ? (
        <Card>
          <CardBody>
            <div role="status" className="flex min-w-0 items-start gap-3">
              <Workflow aria-hidden className="mt-0.5 size-5 shrink-0 text-muted" />
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-ink">{WORKFLOW_COPY.pausedTitle}</h2>
                <p className="mt-0.5 text-sm wrap-anywhere text-muted">
                  {WORKFLOW_COPY.pausedBody}
                </p>
              </div>
            </div>
          </CardBody>
        </Card>
      ) : null}

      {!mailReady ? (
        <Card>
          <CardBody>
            <div
              role="alert"
              className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"
            >
              <div className="flex min-w-0 items-start gap-3">
                <AlertTriangle aria-hidden className="mt-0.5 size-5 shrink-0 text-warn" />
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-ink">{WORKFLOW_COPY.mailTitle}</h2>
                  <p className="mt-0.5 text-sm wrap-anywhere text-muted">
                    {WORKFLOW_COPY.mailBody}
                  </p>
                </div>
              </div>
              <Button
                href="/settings/emails"
                variant="secondary"
                size="sm"
                className="min-h-11 shrink-0 self-start"
              >
                {WORKFLOW_COPY.mailAction}
              </Button>
            </div>
          </CardBody>
        </Card>
      ) : null}

      <section aria-labelledby="all-workflows-heading">
        <Card>
          <CardBody className="space-y-3">
            <h2 id="all-workflows-heading" className="text-base font-semibold text-ink">
              {WORKFLOW_COPY.switchHeading}
            </h2>
            <WorkflowsSwitch paused={paused} />
          </CardBody>
        </Card>
      </section>

      <section className="min-w-0 space-y-3" aria-labelledby="workflows-heading">
        <div>
          <h2 id="workflows-heading" className="text-base font-semibold text-ink">
            {WORKFLOW_COPY.cardsHeading}
          </h2>
          <p className="text-sm text-muted">
            {cards.length} workflow{cards.length === 1 ? "" : "s"}. {WORKFLOW_COPY.cardsHint}
          </p>
        </div>
        <ul className="grid min-w-0 gap-3 md:grid-cols-2">
          {cards.map((card) => (
            <li key={card.id} className="min-w-0">
              <WorkflowCard card={card} timeZone={timeZone} />
            </li>
          ))}
        </ul>
      </section>

      <WorkflowRecentRuns runs={recentRuns} timeZone={timeZone} />

      <p className="sr-only">
        {WORKFLOWS.length} workflows are listed. Each card has its own switch, and the master switch
        writes the workflows paused flag the daily job and triggers read.
      </p>
    </div>
  );
}
