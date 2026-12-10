import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ContactActivity } from "@/components/client/ContactActivity";
import { ContactBookings } from "@/components/client/ContactBookings";
import { LeadNoteCard } from "@/components/client/LeadNoteCard";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { DetailTabs } from "@/components/shared/DetailTabs";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { FactList } from "@/components/shared/FactList";
import { PageHeader } from "@/components/shared/PageHeader";
import { isClientRole } from "@/lib/auth/roles";
import {
  getClientSession,
  getEnabledFeatureKeys,
  getEnabledModuleIds,
} from "@/lib/auth/session";
import { BOOKING_PAGE_SIZE, filteredBookings } from "@/lib/db/appointments";
import { readBookingFilters } from "@/lib/booking-filters";
import { dateInZone } from "@/lib/booking";
import { getContactTimeline, type ActivityCursor } from "@/lib/db/contacts";
import { followUpAssignees } from "@/lib/db/follow-up";
import { getLead, listLeadSources } from "@/lib/db/leads";
import { featureKey } from "@/lib/modules";
import { getServerSupabase } from "@/lib/supabase/server";
import {
  leadDueLabel,
  leadStateFacts,
  leadStateLabel,
  leadTabs,
  leadWonLine,
} from "@/lib/leads";
import { formatDate, formatRelative } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Lead" };

const cursorParam = z
  .string()
  .max(128)
  .transform((value) => value.split("~"))
  .pipe(
    z.tuple([
      z.iso.datetime({ offset: true }),
      z.uuid(),
      z.enum(["message", "appointment", "workflow"]),
    ]),
  )
  .transform(([at, id, kind]) => ({ at, id, kind }))
  .optional()
  .catch(undefined);

const options = z.object({
  tab: z.enum(["overview", "activity", "bookings"]).catch("overview"),
  before: cursorParam,
  after: cursorParam,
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
  if (!session.ok) return <ErrorBox error={session.error} />;

  const { tenant, role } = session.data;
  if (!isClientRole(role)) notFound();

  const supabase = await getServerSupabase();
  if (!supabase) {
    return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} showCode={role === "praxis_admin"} />;
  }

  const { id } = await params;
  const tenantId = tenant.id;
  const [lead, sources, members, enabled, features] = await Promise.all([
    getLead(supabase, tenantId, id),
    listLeadSources(supabase, tenantId),
    followUpAssignees(supabase),
    getEnabledModuleIds(tenantId),
    getEnabledFeatureKeys(tenantId),
  ]);
  const failed = [lead, sources, members].find((result) => !result.ok);
  if (failed && !failed.ok) return <ErrorBox error={failed.error} />;
  if (!lead.ok || !sources.ok || !members.ok) return null;
  if (!lead.data) notFound();

  const record = lead.data;
  const bookingEnabled = features.includes(featureKey("core_crm", "booking_page"));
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
  const sourceLabel =
    sources.data.find((row) => row.key === record.source)?.label ?? record.source;
  const owner = record.action_owner
    ? (members.data.find((member) => member.id === record.action_owner)?.label ?? "Unassigned")
    : "Unassigned";

  const basePath = `/leads/${id}`;
  let content;
  let activityLinks;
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
      const { items, previous, next } = timeline.data;
      const href = (direction: "before" | "after", edge: ActivityCursor) => {
        const query = new URLSearchParams({
          tab,
          [direction]: [edge.at, edge.id, edge.kind].join("~"),
        });
        return `${basePath}?${query.toString()}`;
      };
      content = <ContactActivity items={items} timeZone={timeZone} />;
      activityLinks = (previous || next || (!items.length && (before || after))) && (
        <nav aria-label="Activity pagination" className="flex gap-4 text-sm text-accent">
          {previous && (
            <Link prefetch={false} href={href("after", previous)}>
              Previous
            </Link>
          )}
          {next && (
            <Link prefetch={false} href={href("before", next)}>
              Next
            </Link>
          )}
          {!items.length && <Link href={`${basePath}?tab=activity`}>Newest activity</Link>}
        </nav>
      );
    } else content = <ErrorBox error={timeline.error} />;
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
    } else content = <ErrorBox error={bookings.error} />;
  } else {
    const stateRows = leadStateFacts(record);
    content = (
      <div className="space-y-4">
        <div className="grid gap-4 lg:grid-cols-3">
          <Card>
            <CardHeader title="Person" />
            <CardBody className="space-y-3 border-t border-hairline">
              <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
                {record.phone ? (
                  <a href={`tel:${record.phone}`} className="hover:text-ink">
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

          <Card>
            <CardHeader title="Next step" />
            <CardBody className="space-y-3 border-t border-hairline">
              <p className={record.next_action ? "text-sm text-ink" : "text-sm text-warn"}>
                {record.next_action ?? "No next step"}
              </p>
              <FactList
                rows={[
                  ["Due", due.text],
                  ["Owner", owner],
                ]}
              />
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="State" />
            <CardBody className="space-y-3 border-t border-hairline">
              {record.lifecycle === "won" ? (
                <>
                  <p className="text-sm text-ink">{leadWonLine(record.won_at)}</p>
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
        </div>

        <LeadNoteCard leadId={record.id} note={record.notes} />
      </div>
    );
  }

  const badgeTone = record.lifecycle === "won" ? "ok" : "neutral";

  return (
    <>
      <PageHeader
        title={record.name}
        backHref="/leads"
        breadcrumbs={[{ label: "Leads", href: "/leads" }, { label: record.name }]}
        badges={<Badge tone={badgeTone}>{leadStateLabel(record.lifecycle)}</Badge>}
      />

      <section aria-label={tabs.find((item) => item.value === tab)?.label} className="space-y-4">
        <DetailTabs active={tab} basePath={basePath} tabs={tabs} />
        {content}
        {activityLinks}
      </section>
    </>
  );
}
