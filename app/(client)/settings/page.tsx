import type { Metadata } from "next";
import { CreditCard, ListChecks, Mail, Users } from "lucide-react";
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
import { PLAN_LABEL } from "@/lib/plans";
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
  const canWrite = can(role, "settings.write");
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
            body="Everything here is yours to change. Email templates, fields and business details are yours to edit. Some automated message wording is still managed with pr-axis in this phase, so the system never sends something you have not approved."
          />
        }
      />

      <nav aria-label="Settings" className="mb-4 space-y-2">
        <ul className="flex flex-wrap gap-2">
          {canWrite && role === "client_admin" ? (
            <li>
              <Button href="/settings/users" size="sm" icon={<Users className="size-4" aria-hidden />}>
                Open Users
              </Button>
            </li>
          ) : null}
          {role === "client_admin" ? (
            <li>
              <Button
                href="/settings/plan"
                size="sm"
                icon={<CreditCard className="size-4" aria-hidden />}
              >
                Plan and payment
              </Button>
            </li>
          ) : null}
          {isClientRole(role) ? (
            <li>
              <Button href="/settings/fields" size="sm" icon={<ListChecks className="size-4" aria-hidden />}>
                Open Your fields
              </Button>
            </li>
          ) : null}
          {isClientRole(role) ? (
            <li>
              <Button href="/settings/emails" size="sm" icon={<Mail className="size-4" aria-hidden />}>
                Email templates
              </Button>
            </li>
          ) : null}
          {can(role, "contacts.write") ? (
            <li>
              <Button href="/settings/test-message" size="sm" icon={<Mail className="size-4" aria-hidden />}>
                Send a test message
              </Button>
            </li>
          ) : null}
        </ul>
        <ul className="flex flex-wrap gap-x-4 border-t border-hairline pt-1 text-xs font-medium text-muted">
          {(role === "client_admin"
            ? [
                ["plan", "Plan and payment"],
                ["connections", "Connected accounts"],
                ["business-details", "Business details"],
                ["notifications", "Notifications"],
                ["links", "Links"],
                ["reviews", "Where people leave a review"],
              ]
            : [
                ["connections", "Connected accounts"],
                ["business-details", "Business details"],
                ["notifications", "Notifications"],
                ["links", "Links"],
                ["reviews", "Where people leave a review"],
              ]
          ).map(([id, label]) => (
            <li key={id}>
              <a href={`#${id}`} className="inline-flex min-h-11 items-center py-2 hover:text-ink hover:underline sm:min-h-0">
                {label}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      {role === "client_admin" ? (
        <section id="plan" aria-label="Plan and payment" className="mb-4 scroll-mt-36 md:scroll-mt-24">
          <Card>
            <CardHeader
              title="Plan"
              description={`Current plan: ${PLAN_LABEL[tenant.plan]}`}
            />
            <CardBody className="border-t border-hairline pt-4">
              <p className="text-xs text-muted">
                Move to another plan or buy an extra business slot.
              </p>
              <div className="mt-3">
                <Button
                  href="/settings/plan"
                  size="sm"
                  icon={<CreditCard className="size-4" aria-hidden />}
                >
                  Open Plan and payment
                </Button>
              </div>
            </CardBody>
          </Card>
        </section>
      ) : null}

      <section id="connections" aria-label="Connected accounts" className="mb-4 scroll-mt-36 md:scroll-mt-24">
        <ConnectionsSection
          items={items}
          scope="tenant"
          returnTo="/settings"
          canWrite={canWrite}
          error={error}
          notice={notice}
          metaAppId={metaApp?.clientId ?? null}
          whatsappLoginConfigId={metaApp?.loginConfigId ?? null}
        />
      </section>

      <TenantSettingsForm
        tenant={tenant}
        canWrite={canWrite}
        bookingEnabled={enabled.includes("booking_page")}
      />

      <section id="reviews" aria-label="Where people leave a review" className="mt-4 scroll-mt-36 md:scroll-mt-24">
        <ReviewSettingsCard
          mode={reviewSettings?.ok ? reviewSettings.data.mode : "ours"}
          link={reviewSettings?.ok ? reviewSettings.data.link : null}
          canWrite={canWrite}
        />
      </section>

      <p className="mt-6 text-xs text-muted">
        Automated workflow wording, pipeline stage editing, data export, and two factor authentication
        are managed by pr-axis during setup in this phase.
      </p>
    </>
  );
}
