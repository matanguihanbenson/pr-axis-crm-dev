import type { Metadata } from "next";
import { NeedsNowCard, type Group } from "@/components/client/NeedsNowCard";
import { getNeedsNow } from "@/lib/db/dashboard-now";
import { followUpQueue } from "@/lib/db/follow-up";
import { dateInZone } from "@/lib/booking";
import { dueGroup } from "@/lib/follow-up";
import { getEnabledFeatureKeys } from "@/lib/auth/session";
import { featureKey } from "@/lib/modules";
import { Suspense } from "react";
import { Inbox, ListChecks, TrendingUp } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { SetupChecklist } from "@/components/client/SetupChecklist";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { getClientSession, getEnabledModuleIds } from "@/lib/auth/session";
import {
  getDashboardSnapshot,
  type AttentionContact,
  type DashboardSnapshot,
  type DashboardStats,
} from "@/lib/db/dashboard";
import { getSetupChecklist, type SetupChecklist as SetupChecklistData } from "@/lib/db/setup";
import type { Tenant } from "@/lib/db/types";
import type { Result } from "@/lib/db/result";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { getModule, type ModuleId } from "@/lib/modules";
import { getServerSupabase } from "@/lib/supabase/server";
import { formatRelative, greeting, sourceLabel } from "@/lib/utils/format";
import { reportingInfo } from "@/features/reporting/cards";

export const metadata: Metadata = { title: "Dashboard" };

const CARD_COPY: Array<{
  key: keyof Omit<DashboardStats, "totalContacts">;
  label: string;
  module: ModuleId | null;
  info: { title: string; body: string };
}> = [
  { key: "newLeadsToday", label: "New leads today", module: null, info: reportingInfo.newLeads },
  {
    key: "repliesWaiting",
    label: "Replies waiting",
    module: "instant_reply",
    info: reportingInfo.repliesWaiting,
  },
  { key: "bookingsToday", label: "Bookings today", module: "appointment", info: reportingInfo.bookings },
  { key: "jobsDoneThisWeek", label: "Jobs done this week", module: null, info: reportingInfo.jobsDone },
];

function CardsSkeleton() {
  return (
    <div className="animate-pulse" aria-busy="true" aria-label="Loading summary">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="h-20 rounded-card border border-hairline bg-surface" />
        ))}
      </div>
    </div>
  );
}

function PanelSkeleton({ label }: { label: string }) {
  return (
    <div className="animate-pulse" aria-busy="true" aria-label={label}>
      <div className="h-56 rounded-card border border-hairline bg-surface" />
    </div>
  );
}

/** One failed section says what did not load and offers a retry, without
 *  hiding the sections that did load. */
async function SectionFailure({ error, tenantId }: { error: AppError; tenantId: string }) {
  const failure = await logPageFailure(error, { tenantId, module: "core_crm" });
  return <PanelError failure={failure} />;
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

async function NeedsNow({
  tenantId,
  enabled,
  timeZone,
}: {
  tenantId: string;
  enabled: string[];
  timeZone: string;
}) {
  const db = await getServerSupabase();
  if (!db) return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} />;
  const now = await getNeedsNow(db, tenantId, enabled, timeZone);
  const failure = [now.bookings, now.waiting, now.leads, now.quiet].find(
    (block) => !block.ok,
  );
  if (failure && !failure.ok) {
    return <SectionFailure error={failure.error} tenantId={tenantId} />;
  }
  if (!now.bookings.ok || !now.waiting.ok || !now.leads.ok || !now.quiet.ok) {
    return <SectionFailure error={new AppError("CRM_DATA_FAILED")} tenantId={tenantId} />;
  }
  const groups: Group[] = [
    {
      key: "bookings",
      title: "Today's bookings",
      count: plural(now.bookings.data.count, "booking today", "bookings today"),
      empty: "No booking is left today.",
      block: now.bookings.data,
    },
    {
      key: "waiting",
      title: "Waiting for a reply",
      count: plural(now.waiting.data.count, "message waiting", "messages waiting"),
      empty: "No message is waiting for a reply.",
      block: now.waiting.data,
    },
    {
      key: "leads",
      title: "New leads this week",
      count: plural(now.leads.data.count, "new lead this week", "new leads this week"),
      empty: "No new lead arrived this week.",
      block: now.leads.data,
    },
    {
      key: "quiet",
      title: "Deals with no activity for 7 days",
      count: now.quiet.data.count === 1
        ? "1 deal has gone quiet"
        : `${now.quiet.data.count} deals have gone quiet`,
      empty: "No deal has gone quiet this week.",
      block: now.quiet.data,
    },
  ];
  return (
    <NeedsNowCard
      groups={groups}
      nothing={groups.every((group) => group.block.items.length === 0)}
    />
  );
}

async function DashboardSummary({
  stats,
  setup: setupResult,
  tenant,
  enabled,
}: {
  stats: Promise<Result<DashboardStats>>;
  setup: Promise<Result<SetupChecklistData>>;
  tenant: Tenant;
  enabled: string[];
}) {
  const tenantId = tenant.id;
  const result = await stats;
  if (!result.ok) {
    return (
      <div className="mb-6">
        <SectionFailure error={result.error} tenantId={tenantId} />
      </div>
    );
  }

  const data = result.data;
  const cards = CARD_COPY.filter((card) => !card.module || enabled.includes(card.module));
  const setup = await setupResult;

  return (
    <>
      {setup.ok ? (
        <SetupChecklist checklist={setup.data} />
      ) : (
        <div className="mb-6">
          <SectionFailure error={setup.error} tenantId={tenantId} />
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((card) => (
          <Card key={card.key}>
            <CardBody className="space-y-1 p-4">
              <div className="flex items-center gap-1.5">
                <p className="text-xs text-muted">{card.label}</p>
                <InfoPopover title={card.info.title} label={card.label} body={card.info.body} />
              </div>
              <p className="text-2xl font-semibold tabular-nums text-ink">{data[card.key]}</p>
            </CardBody>
          </Card>
        ))}
      </div>
    </>
  );
}

function AttentionList({ contacts }: { contacts: AttentionContact[] }) {
  return (
    <Card>
      <CardHeader
        title="Needs attention"
        description="Leads that have not replied or have gone quiet."
        action={
          <InfoPopover
            title="Needs attention"
            label="Needs attention"
            body="These are people who have not replied yet or have had no activity for a week. Open one to see the whole history and decide the next step."
            align="end"
          />
        }
      />
      <CardBody>
        {contacts.length === 0 ? (
          <EmptyState
            icon={Inbox}
            title="Nothing is waiting"
            description="Every lead has a reply or a recent touch. New ones will appear here."
            action={
              <Link href="/contacts" className="text-xs text-accent hover:underline">
                Open contacts
              </Link>
            }
          />
        ) : (
          <ul className="divide-y divide-hairline">
            {contacts.map((contact) => (
              <li key={contact.id}>
                <Link
                  href={`/contacts/${contact.id}`}
                  className="flex items-center justify-between gap-3 py-2.5 text-sm hover:text-ink"
                >
                  <span className="truncate text-ink">{contact.name}</span>
                  <span className="shrink-0 text-xs text-muted">
                    {formatRelative(contact.last_activity_at)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}

async function NeedsAttention({
  snapshot,
  tenantId,
}: {
  snapshot: DashboardSnapshot;
  tenantId: string;
}) {
  const result = await snapshot.needsAttention;
  if (!result.ok) return <SectionFailure error={result.error} tenantId={tenantId} />;
  return <AttentionList contacts={result.data} />;
}

function SourceList({ rows }: { rows: Array<{ source: string; count: number }> }) {
  const maxSource = Math.max(1, ...rows.map((row) => row.count));

  return (
    <Card>
      <CardHeader
        title="Leads by source, this week"
        action={
          <InfoPopover
            title="Leads by source"
            label="Leads by source"
            body="Each bar counts the leads that arrived this week from that source. It shows which channel is actually bringing you work."
            align="end"
          />
        }
      />
      <CardBody>
        {rows.length === 0 ? (
          <EmptyState
            icon={TrendingUp}
            title="No leads this week"
            description="When an inquiry arrives from your form, a missed call, or your booking page, it is counted here."
          />
        ) : (
          <ul className="space-y-3">
            {rows.map((row) => (
              <li key={row.source} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted">{sourceLabel(row.source)}</span>
                  <span className="tabular-nums text-ink">{row.count}</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-raised">
                  <div
                    className="h-full rounded-full bg-accent/70"
                    style={{ width: `${(row.count / maxSource) * 100}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}

async function LeadsBySource({
  snapshot,
  tenantId,
}: {
  snapshot: DashboardSnapshot;
  tenantId: string;
}) {
  const result = await snapshot.leadsBySource;
  if (!result.ok) return <SectionFailure error={result.error} tenantId={tenantId} />;
  return <SourceList rows={result.data} />;
}

async function FollowUpQueue({tenantId,timezone,page}: {tenantId:string; timezone:string;page:number}) {
  const features = await getEnabledFeatureKeys(tenantId);
  if (!features.includes(featureKey("core_crm","pipeline"))) return null;
  const contactsEnabled = features.includes(featureKey("core_crm","contacts"));
  const db = await getServerSupabase();
  if (!db) return <ErrorBox error={{code:"CRM_CONFIG_MISSING"}} />;
  const result = await followUpQueue(db,tenantId,page);
  if (!result.ok) return <SectionFailure error={result.error} tenantId={tenantId} />;
  const today = dateInZone(new Date(),timezone);
  return (
    <Card>
      <CardHeader
        title="Follow-ups"
        description="Open opportunities ordered by due date."
        action={
          <InfoPopover
            label="Follow-ups"
            title="Follow-ups"
            body="Each opportunity has its own next action. Due dates use your business timezone."
            align="end"
          />
        }
      />
      <CardBody>
        {result.data.length === 0 ? (
          <EmptyState
            icon={ListChecks}
            title={page ? "No more opportunities" : "No open opportunities"}
            description="Every deal on the pipeline gets a next action and a due date, and it appears here on the day it is due."
            action={
              <Button variant="secondary" href="/pipeline">
                Open pipeline
              </Button>
            }
          />
        ) : (
          <div className="space-y-4">
            {["Overdue","Due today","Upcoming","No next action"].map(group => {
              const rows = result.data.filter(row => (row.action_due ? dueGroup(row.action_due,today) : "No next action") === group);
              return rows.length > 0 && <section key={group}><h3 className="text-xs font-semibold text-muted">{group}</h3><ul className="mt-1 divide-y divide-hairline">
                {rows.map(row => <li key={row.id}><Link href={contactsEnabled
                  ? `/contacts/${row.contact_id}#follow-up-${row.id}`
                  : `/pipeline?pipeline=${row.pipeline_id}&q=${encodeURIComponent(row.title)}`}
                  className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-sm text-ink hover:text-accent">
                  <span className="min-w-0 truncate">{row.title}</span>
                  <span className="shrink-0 text-xs text-muted">{row.next_action ?? "No next action"}{row.action_due ? ` · ${row.action_due}` : ""}</span>
                </Link></li>)}</ul></section>;
            })}
          </div>
        )}
        {page > 0 || result.data.length === 50 ? (
          <div className="mt-3 flex items-center justify-between gap-2 text-xs">
            {page > 0 ? <Link href={`?followUpPage=${page-1}`} className="text-accent hover:underline">Previous</Link> : <span />}
            {result.data.length === 50 ? <Link href={`?followUpPage=${page+1}`} className="text-accent hover:underline">Next</Link> : null}
          </div>
        ) : null}
      </CardBody>
    </Card>
  );
}

export default async function DashboardPage({searchParams}: {searchParams:Promise<{followUpPage?:string}>}) {
  const session = await getClientSession();
  if (!session.ok) {
    const failure = await logPageFailure(
      session.error instanceof AppError
        ? session.error
        : new AppError("CRM_PAGE_LOAD_FAILED"),
      { module: "core_crm" },
    );
    return <PageError failure={failure} />;
  }

  const { tenant, role } = session.data;
  const supabase = await getServerSupabase();
  if (!supabase) {
    return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} showCode={role === "praxis_admin"} />;
  }

  const enabled = await getEnabledModuleIds(tenant.id);
  const snapshot = getDashboardSnapshot(supabase, tenant.id, enabled);
  const setup = getSetupChecklist(supabase, tenant);
  const reportingOn = enabled.includes("reporting");
  const showCode = role === "praxis_admin";

  return (
    <>
      <PageHeader
        title={`${greeting(new Date(), tenant.timezone ?? undefined)}, ${tenant.business_name}`}
        description="Here is where your business stands today."
        info={
          getModule("core_crm") ? (
            <InfoPopover
              title="Dashboard"
              label="Dashboard"
              body="This screen counts today's new leads, the replies waiting for you, today's bookings, and the jobs you finished this week. Every number comes from your own records."
            />
          ) : null
        }
      />

      <div className="mb-6">
        <Suspense fallback={<PanelSkeleton label="Loading what needs you now" />}>
          <NeedsNow
            tenantId={tenant.id}
            enabled={enabled}
            timeZone={tenant.timezone ?? "Asia/Manila"}
          />
        </Suspense>
      </div>

      <Suspense fallback={<CardsSkeleton />}>
        <DashboardSummary
          stats={snapshot.stats}
          setup={setup}
          tenant={tenant}
          enabled={enabled}
        />
      </Suspense>

      {/* The counts come first, so the first screen answers the first question.
          The queue follows them. */}
      <div className="mt-6">
        <Suspense fallback={<PanelSkeleton label="Loading follow-ups" />}>
          <FollowUpQueue tenantId={tenant.id} timezone={tenant.timezone ?? "UTC"} page={Math.min(100000,Math.max(0,parseInt((await searchParams).followUpPage ?? "0",10)||0))} />
        </Suspense>
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Suspense fallback={<PanelSkeleton label="Loading needs attention" />}>
          <NeedsAttention snapshot={snapshot} tenantId={tenant.id} />
        </Suspense>

        {reportingOn ? (
          <Suspense fallback={<PanelSkeleton label="Loading leads by source" />}>
            <LeadsBySource snapshot={snapshot} tenantId={tenant.id} />
          </Suspense>
        ) : null}
      </div>
    </>
  );
}
