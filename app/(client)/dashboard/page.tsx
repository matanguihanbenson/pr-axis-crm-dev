import type { Metadata } from "next";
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
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageHeader } from "@/components/shared/PageHeader";
import { getClientSession, getEnabledModuleIds } from "@/lib/auth/session";
import {
  getDashboardSnapshot,
  type AttentionContact,
  type DashboardSnapshot,
  type DashboardStats,
} from "@/lib/db/dashboard";
import { getConnectionTokens } from "@/lib/db/connections";
import type { Result } from "@/lib/db/result";
import type { AppError } from "@/lib/errors";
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

function SectionError({ error, showCode }: { error: AppError; showCode: boolean }) {
  return (
    <Card>
      <CardBody>
        <ErrorBox error={error} showCode={showCode} />
      </CardBody>
    </Card>
  );
}

async function DashboardSummary({
  stats,
  tenantId,
  enabled,
  showCode,
}: {
  stats: Promise<Result<DashboardStats>>;
  tenantId: string;
  enabled: string[];
  showCode: boolean;
}) {
  const result = await stats;
  if (!result.ok) {
    return (
      <div className="mb-6">
        <SectionError error={result.error} showCode={showCode} />
      </div>
    );
  }

  const data = result.data;
  const cards = CARD_COPY.filter((card) => !card.module || enabled.includes(card.module));
  const onboarding = data.totalContacts === 0;
  const calendarConnected =
    onboarding &&
    (await getConnectionTokens({ kind: "tenant", tenantId }, "google")) !== null;

  return (
    <>
      {onboarding ? (
        <Card className="mb-6">
          <CardHeader
            title="Three steps to get started"
            description="Once these are done, this checklist disappears."
            action={
              <InfoPopover
                title="Getting started"
                label="Getting started"
                body="Add the people you already talk to, connect the calendar you book from, and read the messages the system sends on your behalf. You can change every message later."
                align="end"
              />
            }
          />
          <CardBody className="space-y-3">
            {[
              { label: "Add your first contact", href: "/contacts", done: false },
              { label: "Connect your calendar", href: "/settings", done: calendarConnected },
              { label: "Review your message copy", href: "/settings", done: false },
            ].map((step) => (
              <Link
                key={step.label}
                href={step.href}
                className="flex items-center justify-between rounded-control border border-hairline px-3 py-2.5 text-sm text-ink hover:bg-raised"
              >
                <span>{step.label}</span>
                <span className="text-xs text-muted">{step.done ? "Done" : "Open"}</span>
              </Link>
            ))}
          </CardBody>
        </Card>
      ) : null}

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
                    {contact.stage} · {formatRelative(contact.last_activity_at)}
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
  showCode,
}: {
  snapshot: DashboardSnapshot;
  showCode: boolean;
}) {
  const result = await snapshot.needsAttention;
  if (!result.ok) return <SectionError error={result.error} showCode={showCode} />;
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
  showCode,
}: {
  snapshot: DashboardSnapshot;
  showCode: boolean;
}) {
  const result = await snapshot.leadsBySource;
  if (!result.ok) return <SectionError error={result.error} showCode={showCode} />;
  return <SourceList rows={result.data} />;
}

async function FollowUpQueue({tenantId,timezone,page}: {tenantId:string; timezone:string;page:number}) {
  const features = await getEnabledFeatureKeys(tenantId);
  if (!features.includes(featureKey("core_crm","pipeline"))) return null;
  const contactsEnabled = features.includes(featureKey("core_crm","contacts"));
  const db = await getServerSupabase();
  if (!db) return <ErrorBox error={{code:"CRM_CONFIG_MISSING"}} />;
  const result = await followUpQueue(db,tenantId,page);
  if (!result.ok) return <ErrorBox error={result.error} />;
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
  if (!session.ok) return <ErrorBox error={session.error} />;

  const { tenant, role } = session.data;
  const supabase = await getServerSupabase();
  if (!supabase) {
    return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} showCode={role === "praxis_admin"} />;
  }

  const enabled = await getEnabledModuleIds(tenant.id);
  const snapshot = getDashboardSnapshot(supabase, tenant.id, enabled);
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

      <Suspense fallback={<CardsSkeleton />}>
        <DashboardSummary
          stats={snapshot.stats}
          tenantId={tenant.id}
          enabled={enabled}
          showCode={showCode}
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
          <NeedsAttention snapshot={snapshot} showCode={showCode} />
        </Suspense>

        {reportingOn ? (
          <Suspense fallback={<PanelSkeleton label="Loading leads by source" />}>
            <LeadsBySource snapshot={snapshot} showCode={showCode} />
          </Suspense>
        ) : null}
      </div>
    </>
  );
}
