import type { Metadata } from "next";
import type { ReactNode } from "react";
import { CalendarDays, CreditCard, History, ListChecks, Mail, Plug, RotateCcw, Send, ShieldCheck, Store, UserPlus, Users } from "lucide-react";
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
import { Card, CardHeader } from "@/components/ui/Card";
import { can, isClientRole } from "@/lib/auth/roles";
import { bookingSlotSettingsFrom } from "@/lib/booking";
import { getClientSession, getEnabledModuleIds } from "@/lib/auth/session";
import { readBookingLink } from "@/lib/db/booking-link";
import { loadConnections } from "@/lib/db/connections";
import { getCustomerInvoicePaymentInstructions } from "@/lib/db/customer-invoice-payment-instructions";
import { readPlanLimitState } from "@/lib/db/limits";
import { readTaxPercent } from "@/lib/db/tax-set-aside";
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
  const [bookingLink, reviewSettings, planState, paymentCatalog, sendingDomainView, howToPay, taxPercent] = await Promise.all([
    bookingEnabled ? readBookingLink(tenant.id) : Promise.resolve(null),
    supabase ? getReviewSettings(supabase, tenant.id) : Promise.resolve(null),
    supabase ? readPlanLimitState(supabase, tenant.id) : Promise.resolve(null),
    readPaymentCatalog().catch(() => null),
    admin ? readSendingDomainView(admin, tenant.id) : Promise.resolve(null),
    supabase ? getCustomerInvoicePaymentInstructions(supabase, tenant.id) : Promise.resolve(null),
    supabase ? readTaxPercent(supabase, tenant.id) : Promise.resolve({ ok: true as const, data: null }),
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
            taxPercent={taxPercent.ok ? taxPercent.data : null}
          />
          {isClientRole(role) ? (
            <Card>
              <CardHeader
                title="Your fields"
                description="Extra details you track on a person, a company or a deal."
                icon={<ListChecks className="size-4" aria-hidden />}
                action={
                  <Button href="/settings/fields" size="sm">
                    Open Your fields
                  </Button>
                }
              />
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
          <Card className="divide-y divide-hairline">
            <CardHeader
              title="Team"
              description="The people who sign in for this business, and what each one may do."
              icon={<Users className="size-4" aria-hidden />}
              action={
                canWrite && role === "client_admin" ? (
                  <section className="flex flex-wrap gap-2">
                    <Button href="/settings/users" size="sm">
                      Open Users
                    </Button>
                    <Button
                      href="/settings/users?invite=1"
                      size="sm"
                      variant="primary"
                      icon={<UserPlus className="size-4" aria-hidden />}
                    >
                      Invite member
                    </Button>
                  </section>
                ) : role === "client_user" ? (
                  <section className="space-y-2">
                    <Button
                      href="/settings/users"
                      size="sm"
                      variant="secondary"
                    >
                      Open Users
                    </Button>
                    <p className="text-xs text-muted">Only the business owner can manage the team.</p>
                  </section>
                ) : (
                  <p className="text-xs text-muted">Only the business owner can manage the team.</p>
                )
              }
            />
            {role === "client_admin" ? (
              <>
                <CardHeader
                  title="Sign-in and security"
                  description="See where this account is signed in, and recent sign-in activity."
                  icon={<ShieldCheck className="size-4" aria-hidden />}
                  action={
                    <Button href="/settings/security" size="sm">
                      Open Sign-in and security
                    </Button>
                  }
                />
                <CardHeader
                  title="Recently deleted"
                  description="Bring back a client, project, invoice or quote deleted in the last 30 days."
                  icon={<RotateCcw className="size-4" aria-hidden />}
                  action={
                    <Button href="/settings/recently-deleted" size="sm">
                      Open Recently deleted
                    </Button>
                  }
                />
                <CardHeader
                  title="Activity"
                  description="See who changed contacts, deals, invoices, the team, and the plan, and when."
                  icon={<History className="size-4" aria-hidden />}
                  action={
                    <Button href="/activity" size="sm">
                      Open Activity
                    </Button>
                  }
                />
              </>
            ) : null}
          </Card>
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
          <Card className="divide-y divide-hairline">
            <CardHeader
              title="Plan"
              description={`Current plan: ${PLAN_LABEL[tenant.plan]}. ${role === "client_admin"
                ? "Move to another plan or buy an extra business slot."
                : "Only the business owner can change the plan."}`}
              icon={<CreditCard className="size-4" aria-hidden />}
              action={
                role === "client_admin" ? (
                  <Button href="/settings/plan" size="sm">
                    Open Plan and payment
                  </Button>
                ) : null
              }
            />
            <CardHeader
              title={MODULE_STORE_PAGE.title}
              description={`${MODULE_STORE_PAGE.description} ${role === "client_admin"
                ? MODULE_STORE_PAGE.topLine
                : MODULE_STORE_PAGE.ownerLine}`}
              icon={<Store className="size-4" aria-hidden />}
              action={
                role === "client_admin" ? (
                  <Button href="/settings/store" size="sm">
                    {MODULE_STORE_PAGE.open}
                  </Button>
                ) : null
              }
            />
          </Card>
          <HowToPayCard
            instructions={howToPay?.ok ? howToPay.data : null}
            canEdit={role === "client_admin"}
          />
        </>
      ),
    },
    {
      id: "email",
      content: (
        <>
          {isClientRole(role) || can(role, "contacts.write") ? (
            <Card className="divide-y divide-hairline">
              {isClientRole(role) ? (
                <CardHeader
                  title="Email templates"
                  description="The emails your business sends, with your logo and wording."
                  icon={<Mail className="size-4" aria-hidden />}
                  action={
                    <Button href="/settings/emails" size="sm">
                      Open Email templates
                    </Button>
                  }
                />
              ) : null}
              {can(role, "contacts.write") ? (
                <CardHeader
                  title="Send a test message"
                  description="Send one message to yourself to check the wording and delivery."
                  icon={<Send className="size-4" aria-hidden />}
                  action={
                    <Button href="/settings/test-message" size="sm">
                      Send a test message
                    </Button>
                  }
                />
              ) : null}
            </Card>
          ) : null}
          <EmailSendingDomainCard
            initialView={sendingDomain}
            canWrite={role === "client_admin"}
            suggestedDomain={suggestedDomain}
          />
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
        <>
          <Card>
            <CardHeader
              title="Bookings"
              description="Opening hours, slot length, meeting options and the intro on your booking page."
              icon={<CalendarDays className="size-4" aria-hidden />}
              action={
                bookingEnabled ? (
                  <Button href="/booking" size="sm">
                    Open Booking and Appointments
                  </Button>
                ) : (
                  <p className="text-xs text-muted">Bookings are off for this business.</p>
                )
              }
            />
          </Card>
          {bookingEnabled && bookingLink?.ok ? (
            <BookingLinkCard
              url={bookingLink.data.url}
              active={bookingLink.data.active}
              canWrite={canWrite}
              settings={bookingSlotSettingsFrom(tenant)}
              businessHours={tenant.business_hours}
            />
          ) : null}
        </>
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
              action={
                <Button href="/settings/integrations" size="sm">
                  Open Integrations
                </Button>
              }
            />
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
