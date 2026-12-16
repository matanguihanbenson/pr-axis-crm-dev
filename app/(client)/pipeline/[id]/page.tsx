import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Building2 } from "lucide-react";
import { z } from "zod";
import { Badge } from "@/components/ui/Badge";
import { FollowUpEditor } from "@/components/client/FollowUpEditor";
import { DealTimelinePanel } from "@/components/client/DealTimeline";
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
  DEAL_LINKED_EMPTY,
  dealEmpties,
  getDealPage,
  type DealPage,
} from "@/lib/db/opportunities";
import {
  DEAL_TIMELINE_MAX_PAGE,
  DEAL_TIMELINE_PAGE_SIZE,
  getDealTimelinePage,
} from "@/lib/db/deal-timeline";
import { todayIn } from "@/lib/db/quotes";
import { featureKey } from "@/lib/modules";
import { ContactFields } from "@/components/client/ContactFields";
import { readRecordFields } from "@/lib/db/custom-fields";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { getServerSupabase } from "@/lib/supabase/server";
import { formatDateTime, formatRelative } from "@/lib/utils/format";
import { formatMoney } from "@/lib/utils/money";
import { closeDateLine, dueLine, quietLine } from "@/components/client/pipeline/deal-labels";

export const metadata: Metadata = { title: "Deal" };

export default async function DealDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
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

  const [enabledModuleIds, features, options] = await Promise.all([
    getEnabledModuleIds(tenant.id),
    getEnabledFeatureKeys(tenant.id),
    searchParams,
  ]);
  const loaded = await getDealPage(supabase, tenant.id, id, enabledModuleIds);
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
  const hasMessages = features.includes(featureKey("instant_reply", "messages"));
  const hasCalendar = features.includes(featureKey("appointment", "calendar"));
  const hasQuotes = features.includes(featureKey("core_crm", "quotes"));
  const bookingAvailable = enabledModuleIds.includes("booking_page");
  const now = new Date();
  const today = todayIn(timeZone, now);
  const tlRaw = Array.isArray(options.tl) ? options.tl[0] : options.tl;
  const timelinePage = Math.min(
    DEAL_TIMELINE_MAX_PAGE,
    Math.max(1, Number.parseInt(tlRaw ?? "1", 10) || 1),
  );
  const [dealFields, timeline] = await Promise.all([
    readRecordFields(supabase, tenant.id, "deal", id, tenant.currency_code),
    getDealTimelinePage(supabase, tenant.id, id, {
      limit: timelinePage * DEAL_TIMELINE_PAGE_SIZE,
      page: timelinePage,
      timeZone,
      now,
      today,
      currency: tenant.currency_code ?? null,
      workWord: tenant.work_word,
      bookingDetailsAvailable: bookingAvailable,
      features: {
        hasMessages,
        hasCalendar: hasCalendar || bookingAvailable,
        hasQuotes,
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
  if (!timeline.ok) {
    return (
      <PanelError
        failure={await logPageFailure(timeline.error, { tenantId: tenant.id, module: "pipeline" })}
      />
    );
  }

  return (
    <>
      <PageHeader
        title={deal.title}
        description={page.pipeline ? `On the ${page.pipeline.name} board` : undefined}
        backHref="/pipeline"
        breadcrumbs={[{ label: "Pipeline", href: "/pipeline" }, { label: deal.title }]}
        badges={<Badge>{page.stage.name}</Badge>}
      />

      {timeline.data ? (
        <DealTimelinePanel
          data={timeline.data}
          timeZone={timeZone}
          baseHref={`/pipeline/${deal.id}`}
        />
      ) : null}

      <div className="grid min-w-0 grid-cols-1 items-start gap-4 break-words lg:grid-cols-2">
        <Card>
          <CardHeader title="Next action" />
          <CardBody className="border-t border-hairline">
            <p className="text-sm text-ink">{deal.next_action ?? "No next step"}</p>
            <dl className="mt-3 grid gap-3 sm:grid-cols-2">
              <Fact label="Due">{empties.dueDate ?? dueLine(deal.action_due)}</Fact>
              <Fact label="Owner">{empties.owner ?? page.owner}</Fact>
            </dl>
            {!deal.closed_at && can(role, "contacts.write") && (
              <FollowUpEditor
                key={deal.updated_at}
                opportunity={deal}
                members={page.assignees}
                userId={session.data.userId}
                compact
              />
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Linked records" />
          <CardBody className="grid gap-3 border-t border-hairline">
            <div className="min-w-0">
              <p className="text-xs text-muted">Contact</p>
              {contact ? (
                <Link
                  href={`/contacts/${contact.id}`}
                  className="inline-flex min-h-11 min-w-0 items-center text-sm text-accent underline-offset-2 hover:underline"
                >
                  <span className="wrap-anywhere">{contact.name}</span>
                </Link>
              ) : (
                <p className="text-sm text-muted">{DEAL_LINKED_EMPTY.contact}</p>
              )}
            </div>
            <div className="min-w-0">
              <p className="text-xs text-muted">Company</p>
              {company ? (
                <Link
                  href={`/companies/${company.id}`}
                  className="inline-flex min-h-11 min-w-0 items-center gap-2 text-sm text-accent underline-offset-2 hover:underline"
                >
                  {company.logo_url ? (
                    <img
                      src={company.logo_url}
                      alt=""
                      loading="lazy"
                      className="size-6 shrink-0 rounded-sm object-contain"
                    />
                  ) : (
                    <Building2 className="size-4 shrink-0" aria-hidden />
                  )}
                  <span className="wrap-anywhere">{company.name}</span>
                </Link>
              ) : (
                <p className="text-sm text-muted">{DEAL_LINKED_EMPTY.company}</p>
              )}
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Deal" />
          <CardBody className="border-t border-hairline">
            <dl className="grid gap-3 sm:grid-cols-2">
              <Fact label="Value">
                {empties.value ?? (
                  <span className="tabular-nums">
                    {formatMoney(deal.value_amount, deal.value_currency_code)}
                  </span>
                )}
              </Fact>
              <Fact label="Stage">{page.stage.name}</Fact>
              <Fact label="Expected close">{empties.closeDate ?? closeDateLine(deal.expected_close_date)}</Fact>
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
