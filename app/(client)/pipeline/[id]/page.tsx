import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Badge } from "@/components/ui/Badge";
import { FollowUpEditor } from "@/components/client/FollowUpEditor";
import { DealHeaderCard } from "@/components/client/pipeline/DealHeaderCard";
import { DealActionsCard } from "@/components/client/pipeline/DealActionsCard";
import type { LeadActionTarget } from "@/components/client/LeadActions";
import { DealDetailSections } from "@/components/client/pipeline/DealDetailSections";
import { DealWorkSections } from "@/components/client/pipeline/DealWorkSections";
import { DealActivityCard } from "@/components/client/pipeline/DealActivityCard";
import { can } from "@/lib/auth/roles";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import {
  getClientSession,
  getEnabledFeatureKeys,
  getEnabledModuleIds,
} from "@/lib/auth/session";
import {
  dealEmpties,
  getDealPage,
  type DealPage,
} from "@/lib/db/opportunities";
import { getDealOverview } from "@/lib/db/deal-overview";
import { todayIn } from "@/lib/db/quotes";
import { featureKey } from "@/lib/modules";
import { ContactFields } from "@/components/client/ContactFields";
import { readRecordFields } from "@/lib/db/custom-fields";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { getServerSupabase } from "@/lib/supabase/server";
import { formatDateTime, formatRelative } from "@/lib/utils/format";
import { dueLine, quietLine } from "@/components/client/pipeline/deal-labels";

export const metadata: Metadata = { title: "Deal" };

export default async function DealDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getClientSession();
  if (!session.ok) {
    const failure = await logPageFailure(
      session.error instanceof AppError ? session.error : new AppError("CRM_PAGE_LOAD_FAILED"),
      { module: "pipeline" },
    );
    return <PageError failure={failure} />;
  }

  const { tenant, role } = session.data;
  await requireFeatureEnabled(tenant.id, "core_crm", "pipeline");

  const supabase = await getServerSupabase();
  if (!supabase) {
    return <PageError
      failure={await logPageFailure(new AppError("CRM_CONFIG_MISSING"), {
        tenantId: tenant.id,
        module: "pipeline",
      })}
    />;
  }

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const [enabledModuleIds, features] = await Promise.all([
    getEnabledModuleIds(tenant.id),
    getEnabledFeatureKeys(tenant.id),
  ]);
  const loaded = await getDealPage(supabase, tenant.id, id);
  if (!loaded.ok) {
    return (
      <PanelError
        failure={await logPageFailure(loaded.error, { tenantId: tenant.id, module: "pipeline" })}
      />
    );
  }
  if (!loaded.data) notFound();

  const page: DealPage = loaded.data;
  const { deal, contact } = page;
  const company = contact?.company ?? null;
  const empties = dealEmpties(page);
  const quiet = quietLine(page.quietDays);
  const timeZone = tenant.timezone ?? "UTC";
  const hasCalendar = features.includes(featureKey("appointment", "calendar"));
  const hasQuotes = features.includes(featureKey("core_crm", "quotes"));
  const hasTasks = features.includes(featureKey("core_crm", "tasks"));
  const bookingAvailable = enabledModuleIds.includes("booking_page");
  const canWrite = can(role, "contacts.write");
  const now = new Date();
  const today = todayIn(timeZone, now);

  const [dealFields, overview] = await Promise.all([
    readRecordFields(supabase, tenant.id, "deal", id, tenant.currency_code),
    getDealOverview(supabase, tenant.id, id, {
      timeZone,
      now,
      today,
      currency: tenant.currency_code ?? null,
      bookingDetailsAvailable: bookingAvailable,
      features: {
        hasCalendar: hasCalendar || bookingAvailable,
        hasQuotes,
        hasTasks,
      },
    }),
  ]);
  if (!dealFields.ok) {
    return (
      <PanelError
        failure={await logPageFailure(dealFields.error, { tenantId: tenant.id, module: "pipeline" })}
      />
    );
  }
  if (!overview.ok) {
    return (
      <PanelError
        failure={await logPageFailure(overview.error, { tenantId: tenant.id, module: "pipeline" })}
      />
    );
  }
  if (!overview.data) notFound();

  const lead: LeadActionTarget | null =
    contact && contact.lifecycle === "lead" && !deal.closed_at
      ? {
          id: contact.id,
          name: contact.name,
          phone: contact.phone,
          email: contact.email,
          companyId: company?.id ?? null,
          companyName: company?.name ?? null,
          notes: null,
          lifecycle: contact.lifecycle,
        }
      : null;

  return (
    <>
      <PageHeader
        backHref="/pipeline"
        breadcrumbs={[{ label: "Pipeline", href: "/pipeline" }, { label: deal.title }]}
      />

      <DealHeaderCard
        title={deal.title}
        stageName={page.stage.name}
        valueAmount={deal.value_amount}
        valueCurrency={deal.value_currency_code}
        valueEmpty={empties.value}
        owner={page.owner}
        contact={contact ? { id: contact.id, name: contact.name } : null}
        company={company ? { id: company.id, name: company.name, logoUrl: company.logo_url } : null}
        expectedClose={deal.expected_close_date}
        createdAt={deal.created_at}
        timeZone={timeZone}
      />

      <div className="grid min-w-0 grid-cols-1 items-start gap-4 break-words lg:grid-cols-2">
        <DealActionsCard
          dealId={deal.id}
          dealTitle={deal.title}
          currentStageId={page.stage.id}
          currentStageName={page.stage.name}
          openStages={overview.data.openStages}
          canWrite={canWrite}
          closed={Boolean(deal.closed_at)}
          followUp={
            !deal.closed_at && canWrite ? (
              <FollowUpEditor
                key={deal.updated_at}
                opportunity={deal}
                members={page.assignees}
                userId={session.data.userId}
                compact
              />
            ) : null
          }
          lead={lead}
        />

        <DealDetailSections data={overview.data} timeZone={timeZone} />

        <DealWorkSections data={overview.data} workWord={tenant.work_word} />

        <DealActivityCard entries={overview.data.recentActivity} timeZone={timeZone} />

        <Card>
          <CardHeader title="Next action" />
          <CardBody className="border-t border-hairline">
            <p className="text-sm text-ink">{deal.next_action ?? "No next step"}</p>
            <dl className="mt-3 grid gap-3 sm:grid-cols-2">
              <Fact label="Due">{empties.dueDate ?? dueLine(deal.action_due)}</Fact>
              <Fact label="Owner">{empties.owner ?? page.owner}</Fact>
            </dl>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Deal" />
          <CardBody className="border-t border-hairline">
            <dl className="grid gap-3 sm:grid-cols-2">
              <Fact label="Last activity">
                {!contact || empties.lastActivity ? (
                  empties.lastActivity
                ) : (
                  <>
                    {formatRelative(contact.last_activity_at)}
                    {quiet ? <span className="mt-0.5 block text-warn">{quiet}</span> : null}
                  </>
                )}
              </Fact>
            </dl>
            <div className="mt-4">
              <p className="text-xs text-muted">Tags</p>
              {empties.tags ? (
                <p className="mt-0.5 text-sm text-muted">{empties.tags}</p>
              ) : (
                <div className="mt-1 flex flex-wrap gap-1">
                  {deal.tags.map((tag) => (
                    <Badge key={tag}>{tag}</Badge>
                  ))}
                </div>
              )}
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Notes" />
          <CardBody className="border-t border-hairline">
            {empties.notes ? (
              <p className="text-sm text-muted">{empties.notes}</p>
            ) : (
              <>
                <p className="whitespace-pre-line text-sm text-ink">{deal.notes}</p>
                <p className="mt-2 text-xs text-muted">
                  Last saved {formatDateTime(deal.updated_at, timeZone)}. A deal keeps one note, so
                  this is the date it was last saved.
                </p>
              </>
            )}
          </CardBody>
        </Card>

        <ContactFields fields={dealFields.data.fields} currency={tenant.currency_code ?? null} />
      </div>
    </>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 text-sm wrap-anywhere text-ink">{children}</dd>
    </div>
  );
}
