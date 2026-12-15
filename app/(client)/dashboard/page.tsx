import type { Metadata } from "next";
import { NeedsNowCard, type Group } from "@/components/client/NeedsNowCard";
import { getNeedsNow } from "@/lib/db/dashboard-now";
import { followUpQueue } from "@/lib/db/follow-up";
import { dateInZone } from "@/lib/booking";
import { dueGroup } from "@/lib/follow-up";
import { can } from "@/lib/auth/roles";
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
import { SetupChecklist } from "@/components/client/SetupChecklist";
import { MoneyCard } from "@/components/client/MoneyCard";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { getClientSession, getEnabledFeatureKeys, getEnabledModuleIds } from "@/lib/auth/session";
import {
  getDashboardSnapshot,
  type AttentionContact,
  type DashboardSnapshot,
  type DashboardStats,
} from "@/lib/db/dashboard";
import { getSetupChecklist, type SetupChecklist as SetupChecklistData } from "@/lib/db/setup";
import { getMoneyAtAGlance } from "@/lib/db/money";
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

function PanelSkeleton({ label, compact = false }: { label: string; compact?: boolean }) {
  return (
    <section
      className={cn("rounded-card border border-hairline bg-surface motion-safe:animate-pulse", compact ? "h-20" : "h-44")}
      aria-busy="true"
      aria-label={label}
    />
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
        triggerClassName="min-h-11 w-full justify-start lg:w-auto"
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
            triggerClassName="min-h-11 w-full justify-start lg:w-auto"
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
        className="min-h-11 w-full justify-start lg:w-auto"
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
        className="min-h-11 w-full justify-start lg:w-auto"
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
        className="min-h-11 w-full justify-start lg:w-auto"
      >
        Invite member
      </Button>,
    );
  }

  if (actions.length === 0) return null;
  return <DashboardQuickActions>{actions}</DashboardQuickActions>;
}

async function NeedsNow({
  tenantId,
  enabled,
  timeZone,
  features,
  asOf,
}: {
  tenantId: string;
  enabled: string[];
  timeZone: string;
  features: string[];
  asOf: Date;
}) {
  const db = await getServerSupabase();
  if (!db) return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} />;
  const now = await getNeedsNow(db, tenantId, enabled, timeZone, asOf);
  const sections = [
    ["bookings", featureKey("appointment", "calendar"), "Today's bookings", "No booking is left today."],
    ["waiting", featureKey("instant_reply", "messages"), "Waiting for a reply", "No message is waiting for a reply."],
    ["leads", featureKey("core_crm", "leads"), "New leads this week", "No new lead arrived this week."],
    ["quiet", featureKey("core_crm", "pipeline"), "Deals with no activity for 7 days", "No deal has gone quiet this week."],
  ] as const;
  const groups: Group[] = [];
  const failures = [];
  for (const [key, feature, title, empty] of sections) {
    if (!features.includes(feature)) continue;
    const result = now[key];
    if (result.ok) groups.push({ key, title, empty, block: result.data });
    else failures.push(<SectionFailure key={key} error={result.error} tenantId={tenantId} />);
  }
  return (
    <>
      {groups.length > 0 && <NeedsNowCard groups={groups} />}
      {failures}
    </>
  );
}

async function Setup({ setup, tenantId }: { setup: Promise<Result<SetupChecklistData>>; tenantId: string }) {
  const result = await setup;
  if (!result.ok) return <SectionFailure error={result.error} tenantId={tenantId} />;
  return <SetupChecklist checklist={result.data} />;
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

async function DashboardSummary({
  stats, tenantId, enabled,
}: {
  stats: DashboardSnapshot["stats"];
  tenantId: string;
  enabled: string[];
}) {
  const result = await stats;
  if (!result.ok) return <SectionFailure error={result.error} tenantId={tenantId} />;
  const cards = CARD_COPY.filter((card) => !card.module || enabled.includes(card.module));

  return (
    <Card>
      <dl className={cn(
        "grid gap-px bg-hairline",
        cards.length === 3 ? "grid-cols-1 sm:grid-cols-3" : "grid-cols-2",
        cards.length === 4 && "lg:grid-cols-4",
      )}>
        {cards.map(({ key, label, info, icon: Icon }) => (
          <Stat
            key={key}
            icon={<Icon className="size-4 shrink-0" aria-hidden />}
            className="bg-surface px-4 py-3"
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
        title="Needs attention"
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
  const setup = getSetupChecklist(supabase, tenant);
  const pipeline = features.includes(featureKey("core_crm", "pipeline"));
  const contacts = features.includes(featureKey("core_crm", "contacts"));
  const showAttention = contacts && (enabled.includes("instant_reply") || enabled.includes("nurture"));
  const reporting = enabled.includes("reporting");
  const invoicesOn = features.includes(featureKey("core_crm", "quotes"));
  const today = dateInZone(asOf, timeZone);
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

      <section aria-label="Dashboard" className="grid grid-cols-1 gap-4">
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
        {invoicesOn && (
          <Suspense fallback={<PanelSkeleton label="Loading money" compact />}>
            <MoneySection
              tenantId={tenant.id}
              today={today}
              currency={tenant.currency_code ?? null}
            />
          </Suspense>
        )}
        <Suspense fallback={<PanelSkeleton label="Loading what needs you now" />}>
          <NeedsNow tenantId={tenant.id} enabled={enabled} features={features} timeZone={timeZone} asOf={asOf} />
        </Suspense>
        <Suspense fallback={<PanelSkeleton label="Loading setup" compact />}>
          <Setup tenantId={tenant.id} setup={setup} />
        </Suspense>
        <Suspense fallback={<PanelSkeleton label="Loading summary" compact />}>
          <DashboardSummary stats={snapshot.stats} tenantId={tenant.id} enabled={enabled} />
        </Suspense>

        {(pipeline || reporting || showAttention) && (
          <section aria-label="Follow-ups and insights" className={cn(
            "grid grid-cols-1 items-start gap-4",
            pipeline && (reporting || showAttention) && "lg:grid-cols-5",
            !pipeline && reporting && showAttention && "lg:grid-cols-2",
          )}>
            {pipeline && (
              <section id="follow-ups" className={cn("min-w-0 scroll-mt-32", (reporting || showAttention) && "lg:col-span-3")}>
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
              <aside className={cn("grid min-w-0 grid-cols-1 gap-4", pipeline ? "lg:col-span-2" : "contents")}>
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
          </section>
        )}
      </section>
    </>
  );
}
