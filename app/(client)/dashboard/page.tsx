import type { Metadata } from "next";
import { NeedsYouToday, type TodaySection } from "@/components/client/NeedsYouToday";
import { DashboardNeedsToday } from "@/components/client/DashboardNeedsToday";
import { DashboardTodayCard } from "@/components/client/DashboardTodayCard";
import { getDashboardTodayCard } from "@/lib/db/dashboard-today-card";
import { RecentActivity } from "@/components/client/RecentActivity";
import { getNeedsYouToday, type NeedsYouSnapshot } from "@/lib/db/dashboard-today";
import { getDashboardNeedsToday } from "@/lib/db/dashboard-needs-today";
import { getRecentActivity } from "@/lib/db/dashboard-activity";
import { followUpQueue } from "@/lib/db/follow-up";
import { addDays, dateInZone } from "@/lib/booking";
import { dueGroup } from "@/lib/follow-up";
import { can, canSeeMoney, isClientRole } from "@/lib/auth/roles";
import { listLeadSources } from "@/lib/db/leads";
import { AddLeadDialog } from "@/components/client/AddLeadDialog";
import { AddPersonDialog } from "@/components/client/AddPersonDialog";
import { DashboardQuickActions } from "@/components/client/DashboardQuickActions";
import { ComparisonBars } from "@/components/shared/ComparisonBars";
import { cn } from "@/lib/utils/cn";
import { z } from "zod";
import { Suspense, type ReactNode } from "react";
import {
  CalendarDays,
  CalendarPlus,
  ChartColumn,
  CheckCircle2,
  Inbox,
  ListChecks,
  MessagesSquare,
  ReceiptText,
  UserPlus,
  UserRoundPlus,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader, Stat } from "@/components/ui/Card";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { FirstRunChecklist } from "@/components/client/FirstRunChecklist";
import { MoneyCard } from "@/components/client/MoneyCard";
import { MoneyThisMonthCard } from "@/components/client/MoneyThisMonthCard";
import { DashboardMonthMoneyCard } from "@/components/client/DashboardMonthMoneyCard";
import { DashboardWeekAheadCard } from "@/components/client/DashboardWeekAheadCard";
import { YourWeekCard } from "@/components/client/YourWeekCard";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { PanelSkeleton } from "@/components/shared/PanelSkeleton";
import { getClientSession, getEnabledFeatureKeys, getEnabledModuleIds } from "@/lib/auth/session";
import {
  getDashboardSnapshot,
  type AttentionContact,
  type DashboardSnapshot,
  type DashboardStats,
} from "@/lib/db/dashboard";
import {
  getFirstRunChecklist,
  type FirstRunChecklist as FirstRunChecklistData,
} from "@/lib/db/first-run-checklist";
import { getMoneyAtAGlance } from "@/lib/db/money";
import { getMoneyThisMonth } from "@/lib/db/money-month";
import { listTasks } from "@/lib/db/tasks";
import { reportRange } from "@/lib/db/reports";
import { getReportMoney } from "@/lib/db/reports-money";
import { getDashboardTimeWeek } from "@/lib/db/dashboard-time";
import type { Result } from "@/lib/db/result";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { featureKey, type ModuleId } from "@/lib/modules";
import { getServerSupabase } from "@/lib/supabase/server";
import { formatDate, formatRelative, greeting, sourceLabel } from "@/lib/utils/format";
import { reportingInfo } from "@/features/reporting/cards";

export const metadata: Metadata = { title: "Dashboard" };

const CARD_COPY: Array<{
  key: keyof Omit<DashboardStats, "totalContacts">;
  label: string;
  icon: LucideIcon;
  module: ModuleId | null;
  info: { title: string; body: string };
}> = [
  { key: "newLeadsToday", icon: UserRoundPlus, label: "New leads today", module: null, info: reportingInfo.newLeads },
  {
    key: "repliesWaiting", icon: MessagesSquare,
    label: "Replies waiting",
    module: "instant_reply",
    info: reportingInfo.repliesWaiting,
  },
  { key: "bookingsToday", icon: CalendarDays, label: "Bookings today", module: "appointment", info: reportingInfo.bookings },
  { key: "jobsDoneThisWeek", icon: CheckCircle2, label: "Jobs done this week", module: null, info: reportingInfo.jobsDone },
];

function DashboardAreaHeading({
  id,
  title,
  description,
  href,
}: {
  id: string;
  title: string;
  description: string;
  href?: string;
}) {
  return (
    <div className="min-w-0">
      <h2 id={id} className="flex min-h-11 items-center text-sm leading-5 font-semibold text-ink">
        {href ? (
          <Link href={href} className="inline-flex min-h-11 items-center hover:underline focus-visible:underline">
            {title}
          </Link>
        ) : (
          title
        )}
      </h2>
      <p className="max-w-prose text-xs leading-4 text-muted">{description}</p>
    </div>
  );
}

async function SectionFailure({ error, tenantId }: { error: AppError; tenantId: string }) {
  const failure = await logPageFailure(error, { tenantId, module: "core_crm" });
  return <PanelError failure={failure} />;
}

async function QuickActions({
  tenantId,
  canAddContact,
  canAddLead,
  canInvoice,
  canBook,
  canInvite,
}: {
  tenantId: string;
  canAddContact: boolean;
  canAddLead: boolean;
  canInvoice: boolean;
  canBook: boolean;
  canInvite: boolean;
}) {
  const actions: ReactNode[] = [];

  if (canAddContact) {
    actions.push(
      <AddPersonDialog
        key="contact"
        triggerLabel="Add contact"
        triggerVariant="secondary"
        triggerClassName="min-h-11 w-full justify-start"
      />,
    );
  }

  if (canAddLead) {
    const db = await getServerSupabase();
    if (db) {
      const sources = await listLeadSources(db, tenantId);
      if (sources.ok) {
        actions.push(
          <AddLeadDialog
            key="lead"
            sources={sources.data}
            triggerVariant="secondary"
            triggerClassName="min-h-11 w-full justify-start"
          />,
        );
      } else {
        await logPageFailure(sources.error, { tenantId, module: "leads" });
      }
    }
  }

  if (canInvoice) {
    actions.push(
      <Button
        key="invoice"
        href="/quotes?status=accepted"
        variant="secondary"
        icon={<ReceiptText className="size-4" aria-hidden />}
        className="min-h-11 w-full justify-start"
      >
        New invoice
      </Button>,
    );
  }

  if (canBook) {
    actions.push(
      <Button
        key="booking"
        href="/calendar?new=1"
        variant="secondary"
        icon={<CalendarPlus className="size-4" aria-hidden />}
        className="min-h-11 w-full justify-start"
      >
        Add booking
      </Button>,
    );
  }

  if (canInvite) {
    actions.push(
      <Button
        key="invite"
        href="/settings/users?invite=1"
        variant="secondary"
        icon={<UserPlus className="size-4" aria-hidden />}
        className="min-h-11 w-full justify-start"
      >
        Invite member
      </Button>,
    );
  }

  if (actions.length === 0) return null;
  return <DashboardQuickActions>{actions}</DashboardQuickActions>;
}

async function TodayCardSection({
  tenantId,
  enabled,
  features,
  timeZone,
  asOf,
  currency,
  userId,
  role,
  stacked = false,
}: {
  tenantId: string;
  enabled: string[];
  features: string[];
  timeZone: string;
  asOf: Date;
  currency: string | null;
  userId: string;
  role: Parameters<typeof getDashboardTodayCard>[2]["role"];
  stacked?: boolean;
}) {
  const db = await getServerSupabase();
  if (!db) return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} />;
  const result = await getDashboardTodayCard(db, tenantId, {
    enabledModuleIds: enabled,
    enabledFeatureKeys: features,
    timeZone,
    now: asOf,
    currency,
    userId,
    role,
  });
  if (!result.ok) return <SectionFailure error={result.error} tenantId={tenantId} />;
  return <DashboardTodayCard data={result.data} stacked={stacked} />;
}

async function NeedsTodaySection({
  tenantId,
  enabled,
  features,
  timeZone,
  asOf,
  currency,
  userId,
  role,
  needsYou,
}: {
  tenantId: string;
  enabled: string[];
  features: string[];
  timeZone: string;
  asOf: Date;
  currency: string | null;
  userId: string;
  role: Parameters<typeof getDashboardNeedsToday>[2]["role"];
  needsYou: Promise<NeedsYouSnapshot>;
}) {
  const db = await getServerSupabase();
  if (!db) return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} />;
  const result = await getDashboardNeedsToday(db, tenantId, {
    enabledModuleIds: enabled,
    enabledFeatureKeys: features,
    timeZone,
    now: asOf,
    currency,
    userId,
    role,
    needsYou,
  });
  if (!result.ok) return <SectionFailure error={result.error} tenantId={tenantId} />;
  return <DashboardNeedsToday data={result.data} />;
}

async function NeedsYou({
  tenantId,
  enabled,
  features,
  currency,
  needsYou,
  stacked = false,
}: {
  tenantId: string;
  enabled: string[];
  features: string[];
  currency: string | null;
  needsYou: Promise<NeedsYouSnapshot>;
  stacked?: boolean;
}) {
  const now = await needsYou;
  const sections: TodaySection[] = [];
  const failures: ReactNode[] = [];
  const invoicesOn = features.includes(featureKey("core_crm", "quotes"));
  const calendarOn = features.includes(featureKey("appointment", "calendar"));
  const tasksOn =
    enabled.includes("core_crm") && features.includes(featureKey("core_crm", "tasks"));

  const addOverdue = () => {
    if (!invoicesOn) return;
    if (now.overdue.ok) {
      sections.push({
        key: "invoices",
        title: "Overdue invoices",
        href: "/invoices",
        block: now.overdue.data,
        empty: "No invoice is overdue.",
      });
    } else {
      failures.push(<SectionFailure key="invoices" error={now.overdue.error} tenantId={tenantId} />);
    }
  };
  const addVisits = () => {
    if (!calendarOn) return;
    if (now.visits.ok) {
      sections.push({
        key: "visits",
        title: "Today and next visits",
        href: "/visits",
        block: now.visits.data,
        emptyToday: "No visits booked for today.",
        emptyUpcoming: "No upcoming visits are booked.",
      });
    } else {
      failures.push(<SectionFailure key="visits" error={now.visits.error} tenantId={tenantId} />);
    }
  };
  const addDeals = () => {
    if (!features.includes(featureKey("core_crm", "pipeline"))) return;
    if (now.deals.ok) {
      sections.push({
        key: "deals",
        title: "Deals that need a nudge",
        href: "/pipeline",
        block: now.deals.data,
        empty: "No deal needs a nudge today.",
        rule: "A deal needs a nudge when its next action is past due or it has no activity for 7 days.",
      });
    } else {
      failures.push(<SectionFailure key="deals" error={now.deals.error} tenantId={tenantId} />);
    }
  };
  const addReplies = () => {
    if (!features.includes(featureKey("instant_reply", "messages"))) return;
    if (now.replies.ok) {
      sections.push({
        key: "replies",
        title: "Waiting for replies",
        href: "/messages?view=reply",
        block: now.replies.data,
        empty: "No message is waiting for a reply.",
      });
    } else {
      failures.push(<SectionFailure key="replies" error={now.replies.error} tenantId={tenantId} />);
    }
  };

  addOverdue();
  addVisits();
  addDeals();
  addReplies();
  if (tasksOn && !now.tasks.ok) {
    failures.push(<SectionFailure key="tasks" error={now.tasks.error} tenantId={tenantId} />);
  }
  return (
    <>
      {sections.length > 0 && <NeedsYouToday sections={sections} currency={currency} stacked={stacked} />}
      {failures}
    </>
  );
}

async function RecentActivitySection({
  tenantId,
  enabled,
  features,
  timeZone,
  asOf,
  showContacts,
  showPipeline,
}: {
  tenantId: string;
  enabled: string[];
  features: string[];
  timeZone: string;
  asOf: Date;
  showContacts: boolean;
  showPipeline: boolean;
}) {
  const db = await getServerSupabase();
  if (!db) return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} />;
  const result = await getRecentActivity(
    db,
    tenantId,
    enabled,
    {
      hasPipeline: showPipeline,
      hasCalendar: features.includes(featureKey("appointment", "calendar")),
      hasQuotes: features.includes(featureKey("core_crm", "quotes")),
    },
    timeZone,
    asOf,
    5,
  );
  if (!result.ok) return <SectionFailure error={result.error} tenantId={tenantId} />;
  return (
    <RecentActivity
      entries={result.data}
      timeZone={timeZone}
      showContacts={showContacts}
      showPipeline={showPipeline}
    />
  );
}

async function FirstRunChecklistSection({
  checklist,
  tenantId,
}: {
  checklist: Promise<Result<FirstRunChecklistData>>;
  tenantId: string;
}) {
  const result = await checklist;
  if (!result.ok) return <SectionFailure error={result.error} tenantId={tenantId} />;
  return <FirstRunChecklist checklist={result.data} />;
}

async function MoneySection({
  tenantId,
  today,
  currency,
}: {
  tenantId: string;
  today: string;
  currency: string | null;
}) {
  const db = await getServerSupabase();
  if (!db) return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} />;
  const result = await getMoneyAtAGlance(db, tenantId, today);
  if (!result.ok) return <SectionFailure error={result.error} tenantId={tenantId} />;
  return <MoneyCard data={result.data} currency={currency} />;
}

async function MoneyThisMonthSection({
  tenantId,
  today,
  timeZone,
  currency,
}: {
  tenantId: string;
  today: string;
  timeZone: string;
  currency: string | null;
}) {
  const db = await getServerSupabase();
  if (!db) return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} />;
  const result = await getMoneyThisMonth(db, tenantId, today, timeZone);
  if (!result.ok) return <SectionFailure error={result.error} tenantId={tenantId} />;
  return <MoneyThisMonthCard data={result.data} currency={currency} />;
}

async function YourMoneyThisMonthSection({
  tenantId,
  today,
  timeZone,
  currency,
}: {
  tenantId: string;
  today: string;
  timeZone: string;
  currency: string | null;
}) {
  const db = await getServerSupabase();
  if (!db) return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} />;
  const range = reportRange("this_month", today, timeZone);
  const [money, owed] = await Promise.all([
    getReportMoney(db, tenantId, { from: range.from, to: range.to, currency }),
    getMoneyAtAGlance(db, tenantId, today),
  ]);
  if (!money.ok) return <SectionFailure error={money.error} tenantId={tenantId} />;
  if (!owed.ok) return <SectionFailure error={owed.error} tenantId={tenantId} />;
  const oldest = owed.data.rows.find((row) => row.daysLate > 0) ?? null;
  return (
    <DashboardMonthMoneyCard
      rows={money.data}
      owedCents={owed.data.owedCents}
      oldest={oldest ? { clientName: oldest.customerName, daysLate: oldest.daysLate } : null}
      currency={currency}
    />
  );
}

async function YourWeekAheadSection({
  tenantId,
  today,
  role,
  userId,
}: {
  tenantId: string;
  today: string;
  role: Parameters<typeof getDashboardTimeWeek>[1]["role"];
  userId: string;
}) {
  const db = await getServerSupabase();
  if (!db) return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} />;
  const result = await listTasks(db, tenantId, {
    dueOnOrBefore: addDays(today, 7),
    ownerId: role === "client_user" ? userId : undefined,
  });
  if (!result.ok) return <SectionFailure error={result.error} tenantId={tenantId} />;
  return <DashboardWeekAheadCard tasks={result.data.rows} today={today} />;
}

async function YourWeekSection({
  tenantId,
  role,
}: {
  tenantId: string;
  role: Parameters<typeof getDashboardTimeWeek>[1]["role"];
}) {
  const db = await getServerSupabase();
  if (!db) return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} />;
  const result = await getDashboardTimeWeek(db, { role });
  if (!result.ok) return <SectionFailure error={result.error} tenantId={tenantId} />;
  return <YourWeekCard data={result.data} />;
}

async function DashboardSummary({
  stats, tenantId, enabled, compact = false,
}: {
  stats: DashboardSnapshot["stats"];
  tenantId: string;
  enabled: string[];
  compact?: boolean;
}) {
  const result = await stats;
  if (!result.ok) return <SectionFailure error={result.error} tenantId={tenantId} />;
  const cards = CARD_COPY.filter((card) => !card.module || enabled.includes(card.module));

  return (
    <Card>
      <dl className={cn(
        "grid gap-px bg-hairline",
        compact
          ? "grid-cols-2"
          : cards.length === 3
            ? "grid-cols-1 sm:grid-cols-3"
            : "grid-cols-2",
        !compact && cards.length === 4 && "lg:grid-cols-4",
      )}>
        {cards.map(({ key, label, info, icon: Icon }) => (
          <Stat
            key={key}
            icon={<Icon className="size-4 shrink-0" aria-hidden />}
            className={cn("bg-surface px-4 py-3", compact && cards.length === 3 && "last:col-span-2")}
            label={label}
            info={<InfoPopover title={info.title} label={label} body={info.body} align="end" />}
            value={result.data[key].toLocaleString("en-US")}
          />
        ))}
      </dl>
    </Card>
  );
}

function AttentionList({ contacts }: { contacts: AttentionContact[] }) {
  return (
    <Card>
      <CardHeader
        title={
          <Link
            href="/contacts"
            className="-my-3 inline-flex min-h-11 items-center hover:underline focus-visible:underline"
          >
            Needs attention
          </Link>
        }
        icon={<Inbox className="size-4" />}
        description="Leads that have not replied or have gone quiet."
        info={
          <InfoPopover
            title="Needs attention"
            label="Needs attention"
            body="These are people who have not replied yet or have had no activity for a week. Open one to see the whole history and decide the next step."
            align="end"
          />
        }
      />
      <CardBody className="border-t border-hairline">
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
  return (
    <Card>
      <CardHeader
        title="Leads by source, this week"
        icon={<ChartColumn className="size-4" />}
        description="Where this week's leads came from."
        action={<Button size="sm" href="/reports" variant="secondary">Reports</Button>}
        info={
          <InfoPopover
            title="Leads by source"
            label="Leads by source"
            body="Each bar counts the leads that arrived this week from that source. It shows which channel is actually bringing you work."
            align="end"
          />
        }
      />
      <CardBody className="border-t border-hairline">
        {rows.length ? (
          <ComparisonBars
            label="Leads by source, this week"
            rows={rows.toSorted((a, b) => b.count - a.count).map(({ source, count }) => ({
              key: source, label: sourceLabel(source), count,
            }))}
          />
        ) : (
          <EmptyState
            icon={ChartColumn}
            title="No leads this week"
            description="When an inquiry arrives from your form, a missed call, or your booking page, it is counted here."
            action={
              <Button size="sm" variant="secondary" href="/leads">
                Open leads
              </Button>
            }
          />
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

async function FollowUpQueue({
  tenantId, timezone, page,
}: {
  tenantId: string;
  timezone: string;
  page: number;
}) {
  const db = await getServerSupabase();
  if (!db) return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} />;
  const result = await followUpQueue(db, tenantId, page);
  if (!result.ok) return <SectionFailure error={result.error} tenantId={tenantId} />;
  const today = dateInZone(new Date(), timezone);
  const groups = Object.groupBy(result.data, (row) =>
    row.action_due ? dueGroup(row.action_due, today) : row.next_action ? "No date" : "No next action",
  );

  return (
    <Card>
      <CardHeader
        title="Follow-ups"
        icon={<ListChecks className="size-4" />}
        description="Open opportunities ordered by due date."
        info={
          <InfoPopover
            label="Follow-ups"
            title="Follow-ups"
            body="Each opportunity has its own next action. Due dates use your business timezone."
            align="end"
          />
        }
        action={result.data.length ? <Button size="sm" variant="secondary" href="/pipeline">Open pipeline</Button> : null}
      />
      <CardBody flush className="border-t border-hairline">
        {result.data.length === 0 ? (
          <EmptyState
            icon={ListChecks}
            title={page ? "No more opportunities" : "No open opportunities"}
            description="Open opportunities appear here with their next step and due date."
            action={<Button variant="secondary" href="/pipeline">Open pipeline</Button>}
          />
        ) : (
          (["Overdue", "Due today", "Upcoming", "No date", "No next action"] as const).map((group) => {
            const rows = groups[group];
            if (!rows?.length) return null;
            return (
              <section key={group}>
                <h3 className={cn(
                  "bg-raised/60 px-4 py-2 text-xs font-semibold",
                  group === "Overdue" ? "text-danger" : "text-muted",
                )}>{group}</h3>
                <ul className="divide-y divide-hairline">
                  {rows.map((row) => (
                    <li key={row.id}>
                      <Link
                        href={`/pipeline/${row.id}`}
                        className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2 hover:bg-raised/50"
                      >
                        <span className="min-w-0">
                          <strong className="block text-sm font-medium wrap-anywhere text-ink">{row.title}</strong>
                          <span className="block text-xs wrap-anywhere text-muted">{row.next_action ?? "No next action"}</span>
                        </span>
                        {row.action_due && (
                          <time dateTime={row.action_due} className="text-xs tabular-nums text-muted">
                            {formatDate(row.action_due, "UTC")}
                          </time>
                        )}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })
        )}
        {page > 0 || result.data.length === 50 ? (
          <nav aria-label="Follow-ups" className="flex gap-2 border-t border-hairline px-4 py-2 text-xs">
            {page > 0 && <Link href={`?followUpPage=${page - 1}#follow-ups`} className="touch-target text-accent hover:underline">Previous</Link>}
            {result.data.length === 50 && <Link href={`?followUpPage=${page + 1}#follow-ups`} className="touch-target ml-auto text-accent hover:underline">Next</Link>}
          </nav>
        ) : null}
      </CardBody>
    </Card>
  );
}

const pageNumber = z.coerce.number().int().min(0).max(100000).catch(0);

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ followUpPage?: string }>;
}) {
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

  const [enabled, features, params] = await Promise.all([
    getEnabledModuleIds(tenant.id), getEnabledFeatureKeys(tenant.id), searchParams,
  ]);
  const asOf = new Date();
  const timeZone = tenant.timezone ?? "Asia/Manila";
  const snapshot = getDashboardSnapshot(supabase, tenant.id, enabled, timeZone, asOf);
  const checklist = getFirstRunChecklist(supabase);
  const pipeline = features.includes(featureKey("core_crm", "pipeline"));
  const contacts = features.includes(featureKey("core_crm", "contacts"));
  const showAttention = contacts && (enabled.includes("instant_reply") || enabled.includes("nurture"));
  const reporting = enabled.includes("reporting");
  const invoicesOn = features.includes(featureKey("core_crm", "quotes"));
  const tasksOn = enabled.includes("core_crm") && features.includes(featureKey("core_crm", "tasks"));
  const projectsOn =
    enabled.includes("core_crm") && features.includes(featureKey("core_crm", "projects"));
  const today = dateInZone(asOf, timeZone);
  const needsYouToday = getNeedsYouToday(
    supabase,
    tenant.id,
    enabled,
    features,
    timeZone,
    asOf,
    tenant.currency_code ?? null,
    session.data.userId,
  );
  const canAddLead = features.includes(featureKey("core_crm", "leads")) && can(role, "contacts.write");
  const canAddContact = contacts && can(role, "contacts.write");
  const canInvoice = invoicesOn && can(role, "settings.write");
  const canBook = features.includes(featureKey("appointment", "calendar"));
  const canInvite = role === "client_admin";

  return (
    <>
      <PageHeader
        title={`${greeting(new Date(), tenant.timezone ?? undefined)}, ${tenant.business_name}`}
        description="Here is where your business stands today."
        info={
          <InfoPopover
            title="Dashboard"
            label="Dashboard"
            body="Open a row to take the next step. The counts below come from your business records."
          />
        }
      />

      <section aria-label="Dashboard" className="grid grid-cols-1 gap-y-6">
        <Suspense fallback={<PanelSkeleton label="Loading what needs you today" compact />}>
          <NeedsTodaySection
            tenantId={tenant.id}
            enabled={enabled}
            features={features}
            timeZone={timeZone}
            asOf={asOf}
            currency={tenant.currency_code ?? null}
            userId={session.data.userId}
            role={role}
            needsYou={needsYouToday}
          />
        </Suspense>

        <Suspense fallback={<PanelSkeleton label="Loading first-run checklist" />}>
          <FirstRunChecklistSection tenantId={tenant.id} checklist={checklist} />
        </Suspense>

        <section aria-labelledby="dashboard-today-heading" className="grid grid-cols-1 gap-3">
          <DashboardAreaHeading
            id="dashboard-today-heading"
            title="Today"
            description="Start with what needs a decision first."
          />
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-10">
            <div className="min-w-0 lg:col-span-7">
              <Suspense fallback={<PanelSkeleton label="Loading needs you today" />}>
                <NeedsYou
                  tenantId={tenant.id}
                  enabled={enabled}
                  features={features}
                  currency={tenant.currency_code ?? null}
                  needsYou={needsYouToday}
                />
              </Suspense>
            </div>
            <aside className="grid min-w-0 grid-cols-1 gap-4 lg:col-span-3">
              <Suspense fallback={<PanelSkeleton label="Loading today" compact />}>
                <TodayCardSection
                  tenantId={tenant.id}
                  enabled={enabled}
                  features={features}
                  timeZone={timeZone}
                  asOf={asOf}
                  currency={tenant.currency_code ?? null}
                  userId={session.data.userId}
                  role={role}
                  stacked
                />
              </Suspense>
              <Suspense fallback={<PanelSkeleton label="Loading quick actions" compact />}>
                <QuickActions
                  tenantId={tenant.id}
                  canAddContact={canAddContact}
                  canAddLead={canAddLead}
                  canInvoice={canInvoice}
                  canBook={canBook}
                  canInvite={canInvite}
                />
              </Suspense>
            </aside>
          </div>
        </section>

        <section aria-labelledby="dashboard-overview-heading" className="grid grid-cols-1 gap-3">
          <DashboardAreaHeading
            id="dashboard-overview-heading"
            title="Overview"
            description={invoicesOn ? "Money and the latest key counts." : "The latest key counts."}
            href={reporting ? "/reports" : invoicesOn ? "/invoices" : undefined}
          />
          {invoicesOn && reporting && canSeeMoney(role) && (
            <Suspense fallback={<PanelSkeleton label="Loading your money this month" compact />}>
              <YourMoneyThisMonthSection
                tenantId={tenant.id}
                today={today}
                timeZone={timeZone}
                currency={tenant.currency_code ?? null}
              />
            </Suspense>
          )}
          {tasksOn && isClientRole(role) && (
            <Suspense fallback={<PanelSkeleton label="Loading your week ahead" compact />}>
              <YourWeekAheadSection
                tenantId={tenant.id}
                today={today}
                role={role}
                userId={session.data.userId}
              />
            </Suspense>
          )}
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-10">
            {invoicesOn && (
              <div className="min-w-0 lg:col-span-7">
                <Suspense fallback={<PanelSkeleton label="Loading money" compact />}>
                  <MoneySection
                    tenantId={tenant.id}
                    today={today}
                    currency={tenant.currency_code ?? null}
                  />
                </Suspense>
              </div>
            )}
            <div className={cn("min-w-0", invoicesOn && "lg:col-span-3")}>
              <Suspense fallback={<PanelSkeleton label="Loading summary" compact />}>
                <DashboardSummary
                  stats={snapshot.stats}
                  tenantId={tenant.id}
                  enabled={enabled}
                  compact={invoicesOn}
                />
              </Suspense>
            </div>
          </div>
          {(invoicesOn || projectsOn) && (
            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-10">
              {invoicesOn && (
                <div className={cn("min-w-0", projectsOn ? "lg:col-span-7" : "lg:col-span-10")}>
                  <Suspense fallback={<PanelSkeleton label="Loading money this month" compact />}>
                    <MoneyThisMonthSection
                      tenantId={tenant.id}
                      today={today}
                      timeZone={timeZone}
                      currency={tenant.currency_code ?? null}
                    />
                  </Suspense>
                </div>
              )}
              {projectsOn && (
                <div className={cn("min-w-0", invoicesOn ? "lg:col-span-3" : "lg:col-span-10")}>
                  <Suspense fallback={<PanelSkeleton label="Loading your week" />}>
                    <YourWeekSection tenantId={tenant.id} role={role} />
                  </Suspense>
                </div>
              )}
            </div>
          )}
        </section>

        {(pipeline || reporting || showAttention) && (
          <section aria-labelledby="dashboard-work-heading" className="grid grid-cols-1 gap-3">
            <DashboardAreaHeading
              id="dashboard-work-heading"
              title="Follow-ups and leads"
              description="The open work and leads that need a touch."
              href={pipeline ? "/pipeline" : showAttention ? "/contacts" : "/reports"}
            />
            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-10">
              {pipeline && (
                <section
                  id="follow-ups"
                  className={cn("min-w-0 scroll-mt-32", (reporting || showAttention) && "lg:col-span-7")}
                >
                  <Suspense fallback={<PanelSkeleton label="Loading follow-ups" />}>
                    <FollowUpQueue
                      tenantId={tenant.id}
                      timezone={timeZone}
                      page={pageNumber.parse(params.followUpPage)}
                    />
                  </Suspense>
                </section>
              )}
              {(reporting || showAttention) && (
                <aside
                  className={cn(
                    "grid min-w-0 grid-cols-1 gap-4",
                    pipeline ? "lg:col-span-3" : reporting && showAttention && "lg:grid-cols-2",
                  )}
                >
                  {reporting && (
                    <Suspense fallback={<PanelSkeleton label="Loading leads by source" />}>
                      <LeadsBySource snapshot={snapshot} tenantId={tenant.id} />
                    </Suspense>
                  )}
                  {showAttention && (
                    <Suspense fallback={<PanelSkeleton label="Loading needs attention" />}>
                      <NeedsAttention snapshot={snapshot} tenantId={tenant.id} />
                    </Suspense>
                  )}
                </aside>
              )}
            </div>
          </section>
        )}

        <Suspense fallback={<PanelSkeleton label="Loading recent activity" />}>
          <RecentActivitySection
            tenantId={tenant.id}
            enabled={enabled}
            features={features}
            timeZone={timeZone}
            asOf={asOf}
            showContacts={contacts}
            showPipeline={pipeline}
          />
        </Suspense>
      </section>
    </>
  );
}
