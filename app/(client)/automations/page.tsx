import type { Metadata } from "next";
import { AutomationsWorkspace } from "@/components/client/automations/AutomationsWorkspace";
import { ClientPageFailure } from "@/components/shared/ClientFailure";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, CardBody } from "@/components/ui/Card";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { listAutomations } from "@/lib/db/automations";
import { allowedAutomationTemplates } from "@/lib/automations";
import { listEmailTemplates } from "@/lib/db/email-templates";
import { readPlanLimitState } from "@/lib/db/limits";
import { checkFeature } from "@/lib/limits";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Automations" };

export default async function AutomationsPage({
  searchParams,
}: {
  searchParams: Promise<{ new?: string }>;
}) {
  const session = await getClientSession();
  if (!session.ok) return <ClientPageFailure error={session.error} />;
  const { tenant, role } = session.data;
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
          title="Automations"
          description="Send a saved template email or add a note when a lead, booking or won deal happens."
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

  const [automations, templates] = await Promise.all([
    listAutomations(supabase, tenant.id),
    listEmailTemplates(supabase, tenant.id),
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

  const templateNames = Object.fromEntries(
    templates.data.map((template) => [template.id, template.name]),
  );
  const templateChoices = templates.data.map((template) => ({
    id: template.id,
    name: template.name,
  }));
  const params = await searchParams;
  const canWrite = can(role, "settings.write");

  return (
    <>
      <PageHeader
        title="Automations"
        description="Send a saved template email or add a note when a lead, booking or won deal happens."
        info={
          <span className="sr-only">
            Automations run in this app when a lead or contact is created, a booking is made or a
            deal is marked won.
          </span>
        }
      />
      <AutomationsWorkspace
        automations={automations.data}
        templates={templateChoices}
        templateNames={templateNames}
        automationTemplates={automationTemplates}
        canWrite={canWrite}
        initialCreateOpen={params.new === "1" && canWrite}
      />
    </>
  );
}
