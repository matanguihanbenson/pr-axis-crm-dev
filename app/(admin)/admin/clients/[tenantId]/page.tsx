import type { Metadata } from "next";
import Link from "next/link";
import { AdminActionsCard } from "@/components/admin/clients/AdminActionsCard";
import { ClientDetailTabs } from "@/components/admin/clients/ClientDetailTabs";
import { resolveClientTab } from "@/lib/clients/tabs";
import { ConnectionsCard } from "@/components/admin/clients/ConnectionsCard";
import { CredentialsCard } from "@/components/admin/clients/CredentialsCard";
import { DangerZone } from "@/components/admin/clients/DangerZone";
import { ModulesCard } from "@/components/admin/clients/ModulesCard";
import { NotesCard } from "@/components/admin/clients/NotesCard";
import { OnboardingCard } from "@/components/admin/clients/onboarding/OnboardingCard";
import { PreviewCard } from "@/components/admin/clients/onboarding/PreviewCard";
import { ReviewCard } from "@/components/admin/clients/onboarding/ReviewCard";
import { RecentActivityCard } from "@/components/admin/clients/RecentActivityCard";
import { AppointmentWeek } from "@/components/client/AppointmentWeek";
import { ServicesCard } from "@/components/admin/clients/ServicesCard";
import { StatusActions } from "@/components/admin/clients/StatusActions";
import { TenantHealthCard } from "@/components/admin/clients/TenantHealthCard";
import { TenantOverviewCard } from "@/components/admin/clients/TenantOverviewCard";
import { TenantStatusCard } from "@/components/admin/clients/TenantStatusCard";
import { Breadcrumbs } from "@/components/shared/Breadcrumbs";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { Badge } from "@/components/ui/Badge";
import { getAdminSession } from "@/lib/auth/session";
import { STATUS_LABEL, statusTone } from "@/lib/clients/status";
import { listTenantWeekAppointments } from "@/lib/db/admin-bookings";
import { getTenantDetail } from "@/lib/db/clients";
import { loadConnections } from "@/lib/db/connections";
import { listTenantIntegrations } from "@/lib/db/integrations";
import { connectionItems } from "@/lib/providers/connection-view";
import { listTenantInvoices } from "@/lib/db/invoices";
import { BILLING_CUSTOMER_AVAILABLE } from "@/lib/invoices";
import { listTenantUsers } from "@/lib/db/tenant-users";
import { MODULES } from "@/lib/modules";
import { clientPreviewLink } from "@/lib/onboarding";
import { platformChannelAvailability } from "@/lib/providers/platform";
import { parseServices } from "@/lib/db/services";
import { PLAN_LABEL } from "@/lib/plans";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";
import { readTenantRunHealth } from "@/lib/db/tenant-run-health";
import { EMPTY_RUN_SERIES } from "@/lib/modules/health";
import { weekRange } from "@/lib/utils/calendar-week";
import { formatDate } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Client" };

const PROVIDER_LABEL = { plivo: "Plivo", twilio: "Twilio" } as const;

export default async function AdminClientDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenantId: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const session = await getAdminSession();
  if (!session.ok) return <ErrorBox error={session.error} showCode />;

  const supabase = await getServerSupabase();
  if (!supabase) return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} showCode />;

  const { tenantId } = await params;
  const detail = await getTenantDetail(supabase, tenantId);
  const tenantUsers = await listTenantUsers(tenantId);
  const users = tenantUsers.ok ? tenantUsers.data : [];
  const hasOwner = users.some((member) => member.role === "client_admin");

  if (!detail.ok) return <ErrorBox error={detail.error} showCode />;

  if (!detail.data) {
    return (
      <>
        <Breadcrumbs
          items={[{ label: "Admin", href: "/admin" }, { label: "Clients", href: "/admin/clients" }]}
        />
        <ErrorBox
          error={{ code: "CRM_TENANT_NOT_FOUND" }}
          showCode
          action={
            <Link
              href="/admin/clients"
              className="inline-flex h-9 items-center rounded-control border border-hairline bg-raised px-3 text-xs text-ink"
            >
              Back to Clients
            </Link>
          }
        />
        <p className="mt-2 text-sm text-muted">Client not found.</p>
      </>
    );
  }

  const {
    tenant,
    modules,
    credentials,
    health,
    errors,
    audit,
    notes,
    onboarding,
    messageCopy,
  } = detail.data;
  const services = parseServices(tenant.services);
  const enabled = new Map(modules.map((row) => [row.module_id, row.enabled]));
  const isOn = (id: string, alwaysOn: boolean) => alwaysOn || (enabled.get(id) ?? false);
  const modulesOn = MODULES.filter((module) => isOn(module.id, module.alwaysOn)).length;

  const { tab } = await searchParams;
  const activeTab = resolveClientTab(tab);
  const tenantConnections =
    activeTab === "overview"
      ? await loadConnections({ kind: "tenant", tenantId })
      : null;
  const admin = activeTab === "overview" ? getAdminSupabase() : null;
  const runHealth =
    admin && activeTab === "overview"
      ? await readTenantRunHealth(admin, tenantId, "daily")
      : null;
  const initialRunSeries = runHealth?.ok ? runHealth.data.series : EMPTY_RUN_SERIES;
  const integrations =
    activeTab === "actions" ? await listTenantIntegrations(tenantId) : null;
  const invoices = activeTab === "actions" ? await listTenantInvoices(tenantId) : null;
  const week = weekRange();
  const weekAppointments =
    activeTab === "bookings"
      ? await listTenantWeekAppointments(tenant.id, { from: week.from, to: week.to })
      : null;
  const enabledModuleIds = [
    ...MODULES.filter((module) => module.alwaysOn).map((module) => module.id),
    ...modules.filter((row) => row.enabled).map((row) => row.module_id),
  ];

  return (
    <>
      <Breadcrumbs
        items={[
          { label: "Admin", href: "/admin" },
          { label: "Clients", href: "/admin/clients" },
          { label: tenant.business_name },
        ]}
      />

      {tenant.workflows_paused ? (
        <div className="mb-4 rounded-control border border-hairline bg-raised px-3 py-2 text-sm text-ink">
          Workflows paused
        </div>
      ) : null}

      <header className="mb-6 flex flex-wrap items-start justify-between gap-4 border-b border-hairline pb-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold text-ink">{tenant.business_name}</h1>
            <Badge tone={statusTone(tenant.status)}>{STATUS_LABEL[tenant.status]}</Badge>
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
            <span>{PLAN_LABEL[tenant.plan]}</span>
            <span aria-hidden="true">·</span>
            <span>{PROVIDER_LABEL[tenant.provider]}</span>
            <span aria-hidden="true">·</span>
            <span>Created {formatDate(tenant.created_at)}</span>
          </p>
        </div>
        <StatusActions tenantId={tenant.id} tenantName={tenant.business_name} status={tenant.status} />
      </header>

      <div className="grid gap-4 lg:grid-cols-3 lg:items-start">
        <div className="space-y-4 lg:col-span-2">
          <ClientDetailTabs active={activeTab} basePath={`/admin/clients/${tenant.id}`} />

          {activeTab === "overview" ? (
            <>
              <TenantHealthCard
                tenantId={tenant.id}
                health={health}
                errors={errors}
                initialSeries={initialRunSeries}
                initialWindow="daily"
              />
              <TenantOverviewCard
                tenant={tenant}
                onboarding={onboarding}
                serviceCount={services.length}
              />
            </>
          ) : null}

          {activeTab === "onboarding" ? (
            <OnboardingCard
              tenantId={tenant.id}
              contactName={tenant.contact_name ?? tenant.business_name}
              status={tenant.status}
              onboarding={onboarding}
              channels={await platformChannelAvailability()}
            />
          ) : null}

          {activeTab === "review" ? (
            <>
              <ReviewCard
                tenantId={tenant.id}
                tenantName={tenant.business_name}
                status={tenant.status}
                reviewLink={onboarding.reviewLink}
              />
              <PreviewCard
                tenantId={tenant.id}
                enabled={tenant.preview_enabled}
                link={clientPreviewLink(tenant.slug, tenant.preview_token)}
                expiresAt={tenant.preview_expires_at}
              />
              <ServicesCard tenantId={tenant.id} services={services} />
              <NotesCard tenantId={tenant.id} notes={notes} />
            </>
          ) : null}

          {activeTab === "modules" ? (
            <ModulesCard
              tenantId={tenant.id}
              businessName={tenant.business_name}
              modules={modules}
              messageCopy={messageCopy}
            />
          ) : null}

          {activeTab === "bookings" && weekAppointments ? (
            weekAppointments.ok ? (
              <AppointmentWeek
                weekStart={week.start}
                appointments={weekAppointments.data}
                names={new Map<string, string>()}
                timeZone={tenant.timezone ?? undefined}
                readOnly
              />
            ) : (
              <ErrorBox error={weekAppointments.error} showCode />
            )
          ) : null}

          {activeTab === "activity" ? (
            <RecentActivityCard tenantId={tenant.id} audit={audit} />
          ) : null}

          {activeTab === "actions" ? (
            <AdminActionsCard
              tenantId={tenant.id}
              businessName={tenant.business_name}
              workflowsPaused={tenant.workflows_paused}
              users={users}
              integrations={integrations?.ok ? integrations.data : []}
              invoices={invoices?.ok ? invoices.data : []}
              stripeConnected={
                integrations?.ok
                  ? (integrations.data.find((row) => row.id === "stripe")?.connected ?? false)
                  : false
              }
              hasBillingCustomer={BILLING_CUSTOMER_AVAILABLE}
              plan={tenant.plan}
              enabledModuleIds={enabledModuleIds}
              onboarding={{
                businessName: tenant.business_name,
                businessAddress: tenant.business_address ?? "",
                timezone: tenant.timezone ?? "",
                contactName: tenant.contact_name ?? "",
                contactEmail: tenant.contact_email ?? "",
                contactPhone: tenant.contact_phone ?? "",
                businessPhone: tenant.business_phone ?? "",
                logoUrl: tenant.logo_url ?? "",
                brandColor: tenant.brand_color ?? "",
                missedCallCopy: messageCopy.missedCallCopy,
                instantReplyCopy: messageCopy.instantReplyCopy,
              }}
              channels={await platformChannelAvailability()}
            />
          ) : null}

          {activeTab === "danger" ? (
            <DangerZone
              tenantId={tenant.id}
              tenantName={tenant.business_name}
              status={tenant.status}
            />
          ) : null}
        </div>

        <div className="space-y-4">
          <TenantStatusCard
            tenant={tenant}
            tenantId={tenant.id}
            hasOwner={hasOwner}
            modulesOn={modulesOn}
            modulesTotal={MODULES.length}
          />

          <CredentialsCard
            tenantId={tenant.id}
            tenantProvider={tenant.provider}
            credentials={credentials}
          />

          {tenantConnections ? (
            <ConnectionsCard
              tenantId={tenant.id}
              items={connectionItems(tenantConnections.views)}
            />
          ) : null}
        </div>
      </div>
    </>
  );
}
