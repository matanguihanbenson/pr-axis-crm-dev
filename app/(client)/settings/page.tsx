import type { Metadata } from "next";
import { ConnectionsSection } from "@/components/shared/ConnectionsSection";
import { ReviewSettingsCard } from "@/components/client/ReviewSettingsCard";
import { TenantSettingsForm } from "@/components/client/TenantSettingsForm";
import { ClientPageFailure } from "@/components/shared/ClientFailure";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageHeader } from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { can, isClientRole } from "@/lib/auth/roles";
import { getClientSession, getEnabledModuleIds } from "@/lib/auth/session";
import { loadConnections } from "@/lib/db/connections";
import { getMetaApp } from "@/lib/oauth/apps";
import { getReviewSettings } from "@/lib/db/reviews";
import { connectionItems } from "@/lib/providers/connection-view";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ connected?: string; connect_error?: string }>;
}) {
  const session = await getClientSession();
  if (!session.ok) return <ClientPageFailure error={session.error} />;

  const { tenant, role } = session.data;
  const params = await searchParams;

  const [connections, metaApp, enabled] = await Promise.all([
    loadConnections({ kind: "tenant", tenantId: tenant.id }),
    getMetaApp(),
    getEnabledModuleIds(tenant.id),
  ]);

  const supabase = await getServerSupabase();
  const reviewSettings = supabase ? await getReviewSettings(supabase, tenant.id) : null;

  const items = connectionItems(connections.views);

  const notice = params.connected
    ? `Connected. ${items.find((item) => item.id === params.connected)?.name ?? "The account"} is ready.`
    : null;
  const error = params.connect_error
    ? params.connect_error === "1"
      ? "That connection did not complete. Try again."
      : params.connect_error
    : null;

  return (
    <>
      <PageHeader
        title="Settings"
        description="Your business details, your alerts, the links your customers receive, and the accounts you connect."
        info={
          <InfoPopover
            title="Settings"
            label="Settings"
            body="Everything here is yours to change. The wording of your automated messages is managed with pr-axis for now, so the system never sends something you have not approved."
          />
        }
      />

      <div className="space-y-4" id="connections">
        <ConnectionsSection
          items={items}
          scope="tenant"
          returnTo="/settings"
          canWrite={can(role, "settings.write")}
          error={error}
          notice={notice}
          metaAppId={metaApp?.clientId ?? null}
          whatsappLoginConfigId={metaApp?.loginConfigId ?? null}
        />

        <TenantSettingsForm
          tenant={tenant}
          canWrite={can(role, "settings.write")}
          bookingEnabled={enabled.includes("booking_page")}
        />

        <ReviewSettingsCard
          mode={reviewSettings?.ok ? reviewSettings.data.mode : "ours"}
          link={reviewSettings?.ok ? reviewSettings.data.link : null}
          canWrite={can(role, "settings.write")}
        />

        {isClientRole(role) ? (
          <Card>
            <CardHeader
              title="Your fields"
              description="The facts you keep on a person, in your own order."
            />
            <CardBody className="border-t border-hairline">
              <Button href="/settings/fields" variant="secondary">
                Open Your fields
              </Button>
            </CardBody>
          </Card>
        ) : null}

        {can(role, "settings.write") ? (
          <Card>
            <CardHeader
              title="Users"
              description="The people who sign in for this business, and what each one may do."
            />
            <CardBody className="border-t border-hairline">
              <Button href="/settings/users" variant="secondary">
                Open Users
              </Button>
            </CardBody>
          </Card>
        ) : null}

        <Card>
          <CardHeader
            title="Test message"
            description="Send one email to your own address and check that your business name looks right."
          />
          <CardBody className="border-t border-hairline">
            <Button href="/settings/test-message" variant="secondary">
              Send a test message
            </Button>
          </CardBody>
        </Card>
      </div>

      <p className="mt-6 text-xs text-muted">
        Message wording, pipeline stage editing, data export, and two factor authentication
        are managed by pr-axis during setup in this phase.
      </p>
    </>
  );
}
