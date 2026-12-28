import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ActivityFeed } from "@/components/shared/ActivityFeed";
import { activityCursorParam } from "@/lib/activity-cursor";
import { ContactBookings } from "@/components/client/ContactBookings";
import { LeadActions } from "@/components/client/LeadActions";
import { LeadQuoteCard } from "@/components/client/LeadQuoteCard";
import { LeadNoteCard } from "@/components/client/LeadNoteCard";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { DetailTabs } from "@/components/shared/DetailTabs";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { FactList } from "@/components/shared/FactList";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can, isClientRole } from "@/lib/auth/roles";
import {
  getClientSession,
  getEnabledFeatureKeys,
  getEnabledModuleIds,
} from "@/lib/auth/session";
import { BOOKING_PAGE_SIZE, filteredBookings } from "@/lib/db/appointments";
import { readBookingFilters } from "@/lib/booking-filters";
import { dateInZone } from "@/lib/booking";
import { getContactTimeline } from "@/lib/db/contacts";
import { followUpAssignees } from "@/lib/db/follow-up";
import { getLead, listLeadSources } from "@/lib/db/leads";
import { getProjectForQuote } from "@/lib/db/projects";
import { getQuoteForContact } from "@/lib/db/quotes";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { featureKey } from "@/lib/modules";
import { getServerSupabase } from "@/lib/supabase/server";
import {
  LEAD_QUOTE,
  leadDueLabel,
  leadQuoteLine,
  leadStateFacts,
  leadStateLabel,
  leadTabs,
  leadWonLine,
} from "@/lib/leads";
import { formatDate, formatRelative } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Lead" };

const options = z.object({
  tab: z.enum(["overview", "activity", "bookings"]).catch("overview"),
  before: activityCursorParam,
  after: activityCursorParam,
  page: z.coerce.number().int().min(1).max(100000).catch(1),
});

export default async function LeadDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getClientSession();
  if (!session.ok) {
    const failure = await logPageFailure(
      session.error instanceof AppError
        ? session.error
        : new AppError("CRM_PAGE_LOAD_FAILED"),
      { module: "leads" },
    );
    return <PageError failure={failure} />;
  }

  const { tenant, role } = session.data;
  if (!isClientRole(role)) notFound();
  await requireFeatureEnabled(tenant.id, "core_crm", "leads");

  const supabase = await getServerSupabase();
  if (!supabase) {
    return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} showCode={role === "praxis_admin"} />;
  }

  const { id } = await params;
  const tenantId = tenant.id;
  const canQuote = can(role, "settings.write");
  const [lead, sources, members, enabled, features, quote] = await Promise.all([
    getLead(supabase, tenantId, id),
    listLeadSources(supabase, tenantId),
    followUpAssignees(supabase),
    getEnabledModuleIds(tenantId),
    getEnabledFeatureKeys(tenantId),
    canQuote ? getQuoteForContact(supabase, tenantId, id) : null,
  ]);
  if (!lead.ok) {
    const failure = await logPageFailure(lead.error, {
      tenantId: tenant.id,
      module: "leads",
    });
    return (
      <>
        <PageHeader
          title="Lead"
          backHref="/leads"
          breadcrumbs={[{ label: "Leads", href: "/leads" }]}
        />
        <PanelError failure={failure} />
      </>
    );
  }
  if (!lead.data) notFound();
  const panelFailures: import("react").ReactNode[] = [];
  if (!sources.ok) {
    panelFailures.push(
      <PanelError
        key="sources"
        failure={await logPageFailure(sources.error, {
          tenantId: tenant.id,
          module: "leads",
        })}
      />,
    );
  }
  if (!members.ok) {
    panelFailures.push(
      <PanelError
        key="members"
        failure={await logPageFailure(members.error, {
          tenantId: tenant.id,
          module: "leads",
        })}
      />,
    );
  }

  const record = lead.data;
  const bookingEnabled = features.includes(featureKey("core_crm", "booking_page"));
  const quotesEnabled = features.includes(featureKey("core_crm", "quotes"));
  const leadQuote = quote?.ok ? quote.data : null;
  const leadQuoteState = leadQuote
    ? leadQuoteLine(leadQuote, dateInZone(new Date(), tenant.timezone ?? "UTC"))
    : null;
  const quoteAccepted = leadQuoteState?.status === "accepted";
  const leadProject =
    leadQuote && quoteAccepted ? await getProjectForQuote(supabase, tenantId, leadQuote.id) : null;
  const tabs = leadTabs(bookingEnabled);
  const parsed = options.parse(await searchParams);
  const tab = parsed.tab;
  if (tab === "bookings" && !bookingEnabled) notFound();

  const timeZone = tenant.timezone ?? "UTC";
  const today = dateInZone(new Date(), timeZone);
  const due = leadDueLabel(
    record.action_due,
    today,
    record.action_due ? formatDate(record.action_due) : "",
  );
  const sourceLabel = sources.ok
    ? (sources.data.find((row) => row.key === record.source)?.label ?? record.source)
    : record.source;
  const owner =
    record.action_owner && members.ok
      ? (members.data.find((member) => member.id === record.action_owner)?.label ?? "Unassigned")
      : "Unassigned";

  const basePath = `/leads/${id}`;
  let content;
  let pages = 1;

  if (tab === "activity") {
    const before = parsed.before;
    const after = parsed.after;
    const timeline = await getContactTimeline(
      supabase,
      tenantId,
      id,
      enabled,
      before ?? after,
      !before && !!after,
    );
    if (timeline.ok) {
      content = <ActivityFeed {...timeline.data} timeZone={timeZone} baseHref={basePath + "?tab=activity"} hasCursor={!!(before || after)} />;
    } else {
      content = (
        <PanelError
          failure={await logPageFailure(timeline.error, {
            tenantId: tenant.id,
            module: "leads",
          })}
        />
      );
    }
  } else if (tab === "bookings") {
    const bookings = await filteredBookings(
      supabase,
      tenantId,
      readBookingFilters({}),
      timeZone,
      parsed.page,
      id,
    );
    if (bookings.ok) {
      pages = Math.max(1, Math.ceil(bookings.data.total / BOOKING_PAGE_SIZE));
      content = <ContactBookings rows={bookings.data.rows} timeZone={timeZone} />;
    } else {
      content = (
        <PanelError
          failure={await logPageFailure(bookings.error, {
            tenantId: tenant.id,
            module: "leads",
          })}
        />
      );
    }
  } else {
    const stateRows = leadStateFacts(record);
    content = (
      <div className="space-y-4">
        <div className="grid min-w-0 grid-cols-1 items-start gap-4 break-words lg:grid-cols-2">
          <section className="min-w-0 space-y-4">
            <Card>
              <CardHeader title="Next step" />
              <CardBody className="space-y-3 border-t border-hairline">
                {record.lifecycle === "lead" ? (
                  <>
                    <p className={record.next_action ? "text-sm text-ink" : "text-sm text-warn"}>
                      {record.next_action ?? "No next step"}
                    </p>
                    <FactList
                      rows={[
                        ["Due", due.text],
                        ["Owner", owner],
                      ]}
                    />
                  </>
                ) : (
                  <p className="text-sm text-muted">Not on the board</p>
                )}
              </CardBody>
            </Card>

            {leadQuote && leadQuoteState ? (
              <LeadQuoteCard
                sentence={leadQuoteState.sentence}
                accepted={quoteAccepted}
                quoteId={leadQuote.id}
                quoteNumber={leadQuote.number}
                quoteTitle={leadQuote.title}
                projectId={leadProject?.ok ? (leadProject.data?.id ?? null) : null}
                lead={{
                  id: record.id,
                  name: record.name,
                  phone: record.phone,
                  email: record.email,
                  companyId: record.company_id,
                  companyName: record.company_name,
                }}
              />
            ) : null}

            <Card>
              <CardHeader title="State" />
              <CardBody className="space-y-3 border-t border-hairline">
                {record.lifecycle === "won" ? (
                  <>
                    <p className="text-sm text-ink">
                      {leadWonLine(record.won_at, timeZone)}
                    </p>
                    <Button
                      href={`/contacts/${record.id}`}
                      variant="secondary"
                      size="sm"
                    >
                      Open the contact
                    </Button>
                  </>
                ) : record.lifecycle === "lead" ? (
                  <FactList rows={[["Stage", record.stage_name ?? "None"]]} />
                ) : (
                  <FactList rows={stateRows} />
                )}
              </CardBody>
            </Card>
          </section>

          <Card>
            <CardHeader title="Person" />
            <CardBody className="space-y-3 border-t border-hairline">
              <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
                {record.phone ? (
                  <a href={`tel:${record.phone}`} className="min-w-0 break-all hover:text-ink">
                    {record.phone}
                  </a>
                ) : (
                  <span>No phone</span>
                )}
                {record.email ? (
                  <a href={`mailto:${record.email}`} className="break-all hover:text-ink">
                    {record.email}
                  </a>
                ) : (
                  <span>No email</span>
                )}
              </p>
              <FactList
                rows={[
                  ["Company", record.company_name ?? "No company"],
                  ["Source", sourceLabel],
                  ["Came in", formatDate(record.created_at)],
                  ["Last activity", formatRelative(record.last_activity_at)],
                ]}
              />
            </CardBody>
          </Card>
        </div>

        <LeadNoteCard leadId={record.id} note={record.notes} />
      </div>
    );
  }

  const badgeTone = record.lifecycle === "won" ? "ok" : "neutral";
  const showQuotePress = canQuote && quotesEnabled;
  const quotePress = !showQuotePress ? null : leadQuote ? (
    <Button href={`/quotes/${leadQuote.id}`} size="sm" variant="secondary">
      {LEAD_QUOTE.open}
    </Button>
  ) : record.email ? (
    <Button href={LEAD_QUOTE.newHref(record.id)} size="sm" variant="secondary">
      {LEAD_QUOTE.make}
    </Button>
  ) : (
    <span className="text-xs text-muted">{LEAD_QUOTE.noEmail}</span>
  );

  return (
    <>
      <PageHeader
        title={record.name}
        backHref="/leads"
        breadcrumbs={[{ label: "Leads", href: "/leads" }, { label: record.name }]}
        badges={
          <>
            <Badge tone={badgeTone}>{leadStateLabel(record.lifecycle)}</Badge>
            {showQuotePress && leadQuote ? (
              <Badge tone="neutral">{LEAD_QUOTE.quoteBadge(leadQuote.number)}</Badge>
            ) : null}
          </>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {quotePress}
            <LeadActions
            hideWon={quoteAccepted}
            leads={[
              {
                id: record.id,
                name: record.name,
                phone: record.phone,
                email: record.email,
                companyId: record.company_id,
                companyName: record.company_name,
                notes: record.notes,
                lifecycle: record.lifecycle,
              },
            ]}
            />
          </div>
        }
      />

      <section aria-label={tabs.find((item) => item.value === tab)?.label} className="space-y-4">
        <DetailTabs active={tab} basePath={basePath} tabs={tabs} />
        {panelFailures}
        {content}
      </section>
    </>
  );
}
