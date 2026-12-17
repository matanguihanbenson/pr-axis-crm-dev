import type { Metadata } from "next";
import { AutomationsWorkspace } from "@/components/client/automations/AutomationsWorkspace";
import { ClientPageFailure } from "@/components/shared/ClientFailure";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, CardBody } from "@/components/ui/Card";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { listAutomations } from "@/lib/db/automations";
import { listEmailTemplates } from "@/lib/db/email-templates";
import { planFeatureRefusal } from "@/lib/db/limits";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Automations" };

export default async function AutomationsPage() {
  const session = await getClientSession();
  if (!session.ok) return <ClientPageFailure error={session.error} />;
  const { tenant, role } = session.data;
  await requireFeatureEnabled(tenant.id, "automations", "automations");

  const supabase = await getServerSupabase();
  if (!supabase) return <ClientPageFailure error={{ code: "CRM_CONFIG_MISSING" }} />;

  const planRefusal = await planFeatureRefusal(supabase, tenant.id, "automations");
  if (planRefusal) {
    return (
      <>
        <PageHeader
          title="Automations"
          description="Send a saved template email or add a note when a lead, booking or won deal happens."
        />
        <Card>
          <CardBody>
            <p role="alert" className="text-sm text-muted">
              {planRefusal}
            </p>
          </CardBody>
        </Card>
      </>
    );
  }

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
        canWrite={can(role, "settings.write")}
      />
    </>
  );
}
