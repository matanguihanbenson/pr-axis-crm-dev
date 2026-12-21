import type { Metadata } from "next";
import type { ReactNode } from "react";
import { CalendarDays, CreditCard, History, ListChecks, Mail, Plug, ShieldCheck, Store, UserPlus, Users } from "lucide-react";
import { ConnectionsSection } from "@/components/shared/ConnectionsSection";
import { BookingLinkCard } from "@/components/client/BookingLinkCard";
import { CloseAccountCard } from "@/components/client/CloseAccountCard";
import { DataExportCard } from "@/components/client/settings/DataExportCard";
import { EmailSendingDomainCard } from "@/components/client/EmailSendingDomainCard";
import { HowToPayCard } from "@/components/client/HowToPayCard";
import { PlanUsageCard } from "@/components/client/PlanUsageCard";
import { ReviewSettingsCard } from "@/components/client/ReviewSettingsCard";
import { SettingsTabs } from "@/components/client/SettingsTabs";
import { TenantSettingsForm } from "@/components/client/TenantSettingsForm";
import { ClientPageFailure } from "@/components/shared/ClientFailure";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageHeader } from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { can, isClientRole } from "@/lib/auth/roles";
import { bookingSlotSettingsFrom } from "@/lib/booking";
import { getClientSession, getEnabledModuleIds } from "@/lib/auth/session";
import { readBookingLink } from "@/lib/db/booking-link";
import { loadConnections } from "@/lib/db/connections";
import { getCustomerInvoicePaymentInstructions } from "@/lib/db/customer-invoice-payment-instructions";
import { readPlanLimitState } from "@/lib/db/limits";
import { getMetaApp } from "@/lib/oauth/apps";
import { readPaymentCatalog } from "@/lib/payments/prices";
import { getReviewSettings } from "@/lib/db/reviews";
import { normalizeDomain } from "@/lib/mail/domain";
import { readSendingDomainView } from "@/lib/mail/domain-check";
import { toSendingDomainView } from "@/lib/mail/domain-view";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { MODULE_STORE_PAGE } from "@/lib/module-store";
import { PLAN_LABEL } from "@/lib/plans";
import { connectionItems } from "@/lib/providers/connection-view";
import { parseSettingsTab, type SettingsTabId } from "@/lib/settings-tabs";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string;
    connected?: string;
    connect_error?: string;
  }>;
}) {
  const session = await getClientSession();
  if (!session.ok) return <ClientPageFailure error={session.error} />;

  const { tenant, role } = session.data;
  const canWrite = can(role, "settings.write");
  const params = await searchParams;
  const tab = parseSettingsTab(params.tab);

  const [connections, metaApp, enabled] = await Promise.all([
    loadConnections({ kind: "tenant", tenantId: tenant.id }),
    getMetaApp(),
    getEnabledModuleIds(tenant.id),
  ]);
  const bookingEnabled = enabled.includes("booking_page");

  const supabase = await getServerSupabase();
  const admin = getAdminSupabase();
  const [bookingLink, reviewSettings, planState, paymentCatalog, sendingDomainView, howToPay] = await Promise.all([
    bookingEnabled ? readBookingLink(tenant.id) : Promise.resolve(null),
    supabase ? getReviewSettings(supabase, tenant.id) : Promise.resolve(null),
    supabase ? readPlanLimitState(supabase, tenant.id) : Promise.resolve(null),
    readPaymentCatalog().catch(() => null),
    admin ? readSendingDomainView(admin, tenant.id) : Promise.resolve(null),
    supabase ? getCustomerInvoicePaymentInstructions(supabase, tenant.id) : Promise.resolve(null),
  ]);
  const sendingDomain = sendingDomainView ? toSendingDomainView(sendingDomainView) : null;
  const suggestedDomainResult = normalizeDomain(tenant.contact_email ?? tenant.notify_email ?? "");
  const suggestedDomain = suggestedDomainResult.ok ? suggestedDomainResult.domain : null;

  const items = connectionItems(connections.views);

  const notice = params.connected
    ? `Connected. ${items.find((item) => item.id === params.connected)?.name ?? "The account"} is ready.`
    : null;
  const error = params.connect_error
    ? params.connect_error === "1"
      ? "That connection did not complete. Try again."
      : params.connect_error
    : null;

  const panels: Array<{ id: SettingsTabId; content: ReactNode }> = [
    {
      id: "business",
      content: (
        <>
          <TenantSettingsForm
            tenant={tenant}
            canWrite={canWrite}
            bookingEnabled={enabled.includes("booking_page")}
          />
          {isClientRole(role) ? (
            <Card>
              <CardHeader
                title="Your fields"
                description="Extra details you track on a person, a company or a deal."
                icon={<ListChecks className="size-4" aria-hidden />}
              />
              <CardBody className="border-t border-hairline pt-4">
                <Button
                  href="/settings/fields"
                  size="sm"
                  icon={<ListChecks className="size-4" aria-hidden />}
                >
                  Open Your fields
                </Button>
              </CardBody>
            </Card>
          ) : null}
          <p className="text-xs text-muted">
            Automated workflow wording, pipeline stage editing, and two factor authentication are
            managed by pr-axis during setup in this phase.
          </p>
        </>
      ),
    },
    {
      id: "team",
      content: (
        <>
          <Card>
            <CardHeader
              title="Team"
              description="The people who sign in for this business, and what each one may do."
              icon={<Users className="size-4" aria-hidden />}
            />
            <CardBody className="border-t border-hairline pt-4">
              {canWrite && role === "client_admin" ? (
                <div className="flex flex-wrap gap-2">
                  <Button
                    href="/settings/users"
                    size="sm"
                    icon={<Users className="size-4" aria-hidden />}
                  >
                    Open Users
                  </Button>
                  <Button
                    href="/settings/users?invite=1"
                    size="sm"
                    variant="secondary"
                    icon={<UserPlus className="size-4" aria-hidden />}
                  >
                    Invite member
                  </Button>
                </div>
              ) : role === "client_user" ? (
                <div className="space-y-2">
                  <Button
                    href="/settings/users"
                    size="sm"
                    variant="secondary"
                    icon={<Users className="size-4" aria-hidden />}
                  >
                    Open Users
                  </Button>
                  <p className="text-xs text-muted">Only the business owner can manage the team.</p>
                </div>
              ) : (
                <p className="text-xs text-muted">Only the business owner can manage the team.</p>
              )}
            </CardBody>
          </Card>
          {role === "client_admin" ? (
            <>
              <Card>
                <CardHeader
                  title="Sign-in and security"
                  description="See where this account is signed in, and recent sign-in activity."
                  icon={<ShieldCheck className="size-4" aria-hidden />}
                />
                <CardBody className="border-t border-hairline pt-4">
                  <Button
                    href="/settings/security"
                    size="sm"
                    icon={<ShieldCheck className="size-4" aria-hidden />}
                  >
                    Open Sign-in and security
                  </Button>
                </CardBody>
              </Card>
              <Card>
                <CardHeader
                  title="Activity"
                  description="See who changed contacts, deals, invoices, the team, and the plan, and when."
                  icon={<History className="size-4" aria-hidden />}
                />
                <CardBody className="border-t border-hairline pt-4">
                  <Button
                    href="/settings/activity"
                    size="sm"
                    icon={<History className="size-4" aria-hidden />}
                  >
                    Open Activity
                  </Button>
                </CardBody>
              </Card>
            </>
          ) : null}
          {isClientRole(role) ? (
            <DataExportCard canDownload={can(role, "data.export")} />
          ) : null}
          {isClientRole(role) ? <CloseAccountCard /> : null}
        </>
      ),
    },
    {
      id: "money",
      content: (
        <>
          <PlanUsageCard
            state={planState?.ok ? planState.data : null}
            catalog={paymentCatalog}
          />
          <Card>
            <CardHeader
              title="Plan"
              description={`Current plan: ${PLAN_LABEL[tenant.plan]}`}
              icon={<CreditCard className="size-4" aria-hidden />}
            />
            <CardBody className="border-t border-hairline pt-4">
              {role === "client_admin" ? (
                <>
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
                </>
              ) : (
                <p className="text-xs text-muted">Only the business owner can change the plan.</p>
              )}
            </CardBody>
          </Card>
          <HowToPayCard
            instructions={howToPay?.ok ? howToPay.data : null}
            canEdit={role === "client_admin"}
          />
          <Card>
            <CardHeader
              title={MODULE_STORE_PAGE.title}
              description={MODULE_STORE_PAGE.description}
              icon={<Store className="size-4" aria-hidden />}
            />
            <CardBody className="border-t border-hairline pt-4">
              {role === "client_admin" ? (
                <>
                  <p className="text-xs text-muted">{MODULE_STORE_PAGE.topLine}</p>
                  <div className="mt-3">
                    <Button
                      href="/settings/store"
                      size="sm"
                      icon={<Store className="size-4" aria-hidden />}
                    >
                      {MODULE_STORE_PAGE.open}
                    </Button>
                  </div>
                </>
              ) : (
                <p className="text-xs text-muted">{MODULE_STORE_PAGE.ownerLine}</p>
              )}
            </CardBody>
          </Card>
        </>
      ),
    },
    {
      id: "email",
      content: (
        <>
          {isClientRole(role) ? (
            <Card>
              <CardHeader
                title="Email templates"
                description="The emails your business sends, with your logo and wording."
                icon={<Mail className="size-4" aria-hidden />}
              />
              <CardBody className="border-t border-hairline pt-4">
                <Button
                  href="/settings/emails"
                  size="sm"
                  icon={<Mail className="size-4" aria-hidden />}
                >
                  Open Email templates
                </Button>
              </CardBody>
            </Card>
          ) : null}
          <EmailSendingDomainCard
            initialView={sendingDomain}
            canWrite={role === "client_admin"}
            suggestedDomain={suggestedDomain}
          />
          {can(role, "contacts.write") ? (
            <Card>
              <CardHeader
                title="Send a test message"
                description="Send one message to yourself to check the wording and delivery."
                icon={<Mail className="size-4" aria-hidden />}
              />
              <CardBody className="border-t border-hairline pt-4">
                <Button
                  href="/settings/test-message"
                  size="sm"
                  icon={<Mail className="size-4" aria-hidden />}
                >
                  Send a test message
                </Button>
              </CardBody>
            </Card>
          ) : null}
          <ReviewSettingsCard
            mode={reviewSettings?.ok ? reviewSettings.data.mode : "ours"}
            link={reviewSettings?.ok ? reviewSettings.data.link : null}
            canWrite={canWrite}
          />
        </>
      ),
    },
    {
      id: "bookings",
      content: (
        <Card>
          <CardHeader
            title="Bookings"
            description="Opening hours, slot length, meeting options and the intro on your booking page."
            icon={<CalendarDays className="size-4" aria-hidden />}
          />
          <CardBody className="border-t border-hairline pt-4">
            {bookingEnabled ? (
              <div className="space-y-4">
                {bookingLink?.ok ? (
                  <BookingLinkCard
                    url={bookingLink.data.url}
                    active={bookingLink.data.active}
                    canWrite={canWrite}
                    settings={bookingSlotSettingsFrom(tenant)}
                    businessHours={tenant.business_hours}
                  />
                ) : null}
                <Button
                  href="/booking"
                  size="sm"
                  icon={<CalendarDays className="size-4" aria-hidden />}
                >
                  Open Booking and Appointments
                </Button>
              </div>
            ) : (
              <p className="text-xs text-muted">Bookings are off for this business.</p>
            )}
          </CardBody>
        </Card>
      ),
    },
    {
      id: "connections",
      content: (
        <>
          <Card>
            <CardHeader
              title="Integrations"
              description="See which connections work and which one still needs a key."
              icon={<Plug className="size-4" aria-hidden />}
            />
            <CardBody className="border-t border-hairline pt-4">
              <Button
                href="/settings/integrations"
                size="sm"
                icon={<Plug className="size-4" aria-hidden />}
              >
                Open Integrations
              </Button>
            </CardBody>
          </Card>
          <ConnectionsSection
          layout="settings"
          items={items}
          scope="tenant"
          returnTo="/settings?tab=connections"
          canWrite={canWrite}
          error={error}
          notice={notice}
          metaAppId={metaApp?.clientId ?? null}
          whatsappLoginConfigId={metaApp?.loginConfigId ?? null}
        />
        </>
      ),
    },
  ];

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

      <SettingsTabs initialTab={tab} panels={panels} />
    </>
  );
}
