import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  activitySentence,
  actorNear,
  type ActivityAction,
  type ActivityTargetType,
} from "@/lib/activity";
import { formatDate } from "@/lib/utils/format";
import { getContactVisits, visitStatusWords } from "./contact-visits";
import { profileNames } from "./profile-names";
import { todayIn } from "./quotes";
import { query, type Result } from "./result";
import { taskDueWords } from "./tasks";
import {
  invoiceStateWord,
  readInvoices,
  readQuoteDetails,
  readQuoteIdsByContacts,
  readStageEvents,
  type InvoiceRow,
} from "./timeline-shared";
import type { QuoteDetail } from "@/lib/quotes-words";

export const DEAL_OVERVIEW_LIMITS = {
  stageEvents: 1000,
  activityScan: 50,
  recentActivity: 5,
  tasks: 50,
  quotes: 500,
  invoices: 500,
} as const;

export type DealOverviewFeatures = {
  hasQuotes?: boolean;
  hasCalendar?: boolean;
  hasTasks?: boolean;
};

export type DealOverviewOptions = {
  timeZone?: string;
  today?: string;
  now?: Date;
  currency?: string | null;
  bookingDetailsAvailable?: boolean;
  features?: DealOverviewFeatures;
};

export type DealStageChange = {
  id: string;
  from: string | null;
  to: string;
  actorName: string;
  at: string;
};

export type DealQuoteItem = {
  id: string;
  number: string;
  title: string;
  href: string;
  statusWords: string;
  totalCents: number;
  currency: string;
  at: string;
};

export type DealInvoiceItem = {
  id: string;
  number: string;
  href: string;
  stateWord: string;
  totalCents: number;
  owedCents: number;
  currency: string;
  overdue: boolean;
  at: string;
};

export type DealTaskItem = {
  id: string;
  title: string;
  dueDate: string;
  dueWords: string;
  dueLabel: string;
  ownerName: string;
  href: string;
};

export type DealVisitItem = {
  id: string;
  day: string;
  time: string;
  name: string;
  statusWords: string;
  staffName: string | null;
  href: string;
  cancelled: boolean;
};

export type DealActivityItem = {
  id: string;
  sentence: string;
  actor: string;
  at: string;
};

export type DealOpenStage = {
  id: string;
  name: string;
};

export type DealOverview = {
  stageHistory: DealStageChange[];
  quotes: DealQuoteItem[];
  invoices: DealInvoiceItem[];
  tasks: DealTaskItem[];
  visits: DealVisitItem[];
  recentActivity: DealActivityItem[];
  openStages: DealOpenStage[];
  showQuotes: boolean;
  showInvoices: boolean;
  showTasks: boolean;
  showVisits: boolean;
};

type Joined<T> = T | T[] | null;

function one<T>(value: Joined<T>): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

type DealRow = {
  id: string;
  title: string;
  pipeline_id: string;
  stage_id: string;
  created_at: string;
  updated_at: string;
  contact: Joined<{
    id: string;
    name: string;
    email: string | null;
    company: Joined<{ id: string; name: string; logo_url: string | null }>;
  }>;
  stage: Joined<{ id: string; name: string }>;
};

type ActivityLogRow = {
  id: string;
  actor_name: string;
  action: string;
  target_label: string;
  created_at: string;
};

type TaskRow = {
  id: string;
  title: string;
  due_date: string;
  owner: string | null;
  created_at: string;
};

const DEAL_OVERVIEW_SELECT =
  "id, title, pipeline_id, stage_id, created_at, updated_at, contact:contacts(id, name, email, company:companies(id, name, logo_url)), stage:pipeline_stages(id, name)";

/**
 * Everything the deal page shows beyond the header facts. Every read is
 * tenant-scoped, and every related record comes from this deal's own contact,
 * company, pipeline or id. Another business's deal id returns null.
 */
export async function getDealOverview(
  supabase: SupabaseClient,
  tenantId: string,
  dealId: string,
  options: DealOverviewOptions = {},
): Promise<Result<DealOverview | null>> {
  const dealResult = await query<DealRow | null>(() =>
    supabase
      .from("opportunities")
      .select(DEAL_OVERVIEW_SELECT)
      .eq("tenant_id", tenantId)
      .eq("id", dealId)
      .maybeSingle(),
  );
  if (!dealResult.ok) return dealResult;
  const row = dealResult.data;
  if (!row) return { ok: true, data: null };

  const timeZone = options.timeZone ?? "Asia/Manila";
  const now = options.now ?? new Date();
  const today = options.today ?? todayIn(timeZone, now);
  const features = {
    hasQuotes: options.features?.hasQuotes ?? false,
    hasCalendar: options.features?.hasCalendar ?? false,
    hasTasks: options.features?.hasTasks ?? false,
  };
  const bookingDetailsAvailable = options.bookingDetailsAvailable ?? false;
  const contactRow = one(row.contact);
  const companyRow = contactRow ? one(contactRow.company) : null;
  const contact = contactRow ? { id: contactRow.id, name: contactRow.name } : null;
  const company = companyRow ? { id: companyRow.id, name: companyRow.name } : null;
  const stage = one(row.stage);
  const currency = options.currency ?? "USD";

  const [
    stageEvents,
    activityRows,
    visits,
    invoiceRows,
    contactQuoteIds,
    openStages,
    tasks,
  ] = await Promise.all([
    readStageEvents(supabase, tenantId, { opportunityId: row.id }, DEAL_OVERVIEW_LIMITS.stageEvents),
    query<ActivityLogRow[]>(() =>
      supabase
        .from("activity_log")
        .select("id, actor_name, action, target_label, created_at")
        .eq("tenant_id", tenantId)
        .eq("target_type", "deal")
        .eq("target_label", row.title)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(DEAL_OVERVIEW_LIMITS.activityScan),
    ),
    features.hasCalendar && contact
      ? getContactVisits(supabase, tenantId, contact.id, timeZone, options.currency ?? null, now)
      : Promise.resolve({ ok: true as const, data: null }),
    features.hasQuotes
      ? readInvoices(supabase, tenantId, { contactId: contact?.id, companyId: company?.id }, today)
      : Promise.resolve({ ok: true as const, data: [] as InvoiceRow[] }),
    features.hasQuotes
      ? readQuoteIdsByContacts(supabase, tenantId, contact ? [contact.id] : [])
      : Promise.resolve({ ok: true as const, data: [] as string[] }),
    query<DealOpenStage[]>(() =>
      supabase
        .from("pipeline_stages")
        .select("id, name")
        .eq("tenant_id", tenantId)
        .eq("pipeline_id", row.pipeline_id)
        .eq("is_won", false)
        .eq("is_lost", false)
        .order("position", { ascending: true })
        .order("id", { ascending: true }),
    ),
    features.hasTasks
      ? query<TaskRow[]>(() =>
          supabase
            .from("tasks")
            .select("id, title, due_date, owner, created_at")
            .eq("tenant_id", tenantId)
            .eq("opportunity_id", row.id)
            .eq("status", "open")
            .order("due_date", { ascending: true })
            .order("created_at", { ascending: true })
            .order("id", { ascending: true })
            .limit(DEAL_OVERVIEW_LIMITS.tasks),
        )
      : Promise.resolve({ ok: true as const, data: [] as TaskRow[] }),
  ]);

  if (!stageEvents.ok) return stageEvents;
  if (!activityRows.ok) return activityRows;
  if (!visits.ok) return visits;
  if (!invoiceRows.ok) return invoiceRows;
  if (!contactQuoteIds.ok) return contactQuoteIds;
  if (!openStages.ok) return openStages;
  if (!tasks.ok) return tasks;

  const stageIds = new Set<string>();
  if (stage?.id) stageIds.add(stage.id);
  for (const event of stageEvents.data) {
    if (event.from_stage_id) stageIds.add(event.from_stage_id);
    if (event.to_stage_id) stageIds.add(event.to_stage_id);
  }
  const stageNames = new Map<string, string>();
  if (stageIds.size > 0) {
    const names = await query<Array<{ id: string; name: string }>>(() =>
      supabase
        .from("pipeline_stages")
        .select("id, name")
        .eq("tenant_id", tenantId)
        .in("id", [...stageIds]),
    );
    if (!names.ok) return names;
    for (const stageName of names.data) stageNames.set(stageName.id, stageName.name);
  }

  const quoteIds = new Set<string>(contactQuoteIds.data);
  for (const invoice of invoiceRows.data) {
    if (invoice.detail.quoteId) quoteIds.add(invoice.detail.quoteId);
  }
  const quoteResult = await readQuoteDetails(supabase, tenantId, quoteIds, today);
  if (!quoteResult.ok) return quoteResult;

  const activity = activityRows.data;
  const stageHistory: DealStageChange[] = stageEvents.data.map((event) => ({
    id: event.id,
    from: event.from_stage_id ? stageNames.get(event.from_stage_id) ?? null : null,
    to: event.to_stage_id ? stageNames.get(event.to_stage_id) ?? "another stage" : "another stage",
    actorName: actorNear(activity, "deal.updated", event.moved_at) ?? "Team member",
    at: event.moved_at,
  }));

  const quotes: DealQuoteItem[] = quoteResult.data
    .map((quote: QuoteDetail) => ({
      id: quote.id,
      number: quote.number,
      title: quote.title,
      href: `/quotes/${quote.id}`,
      statusWords: quote.statusWords,
      totalCents: quote.totalCents,
      currency,
      at: quote.decidedAt ?? quote.answeredAt ?? quote.sentAt ?? quote.createdAt,
    }))
    .sort(
      (left, right) => right.at.localeCompare(left.at) || right.id.localeCompare(left.id),
    )
    .slice(0, DEAL_OVERVIEW_LIMITS.quotes);

  const invoices: DealInvoiceItem[] = invoiceRows.data
    .map(({ detail }) => {
      const state = invoiceStateWord(detail);
      return {
        id: detail.id,
        number: detail.number,
        href: `/invoices/${detail.id}`,
        stateWord: state.stateWord,
        totalCents: detail.totalCents,
        owedCents: detail.owedCents,
        currency: detail.currency,
        overdue: state.overdue,
        at:
          detail.paidAt ??
          detail.sentAt ??
          detail.voidedAt ??
          detail.createdAt,
      };
    })
    .sort(
      (left, right) => right.at.localeCompare(left.at) || right.id.localeCompare(left.id),
    )
    .slice(0, DEAL_OVERVIEW_LIMITS.invoices);

  const taskOwners = await profileNames(
    tasks.data.map((task) => task.owner).filter((id): id is string => Boolean(id)),
  );
  const taskItems: DealTaskItem[] = tasks.data.map((task) => ({
    id: task.id,
    title: task.title,
    dueDate: task.due_date,
    dueWords: taskDueWords(task, today),
    dueLabel: formatDate(`${task.due_date}T12:00:00Z`, "UTC"),
    ownerName: task.owner
      ? taskOwners.get(task.owner)?.trim() || "Team member"
      : "Unassigned",
    href: `/tasks/${task.id}`,
  }));

  const visitHref = (visitId: string) =>
    bookingDetailsAvailable
      ? `/booking/details/${visitId}`
      : contact
        ? `/contacts/${contact.id}?tab=visits`
        : "/contacts";
  const visitItems: DealVisitItem[] = visits.data
    ? visits.data.visits.map((visit) => ({
        id: visit.id,
        day: visit.day,
        time: visit.time,
        name: visit.serviceName ?? visit.title,
        statusWords: visitStatusWords(visit.status),
        staffName: visit.staffName,
        href: visitHref(visit.id),
        cancelled: visit.cancelled,
      }))
    : [];

  const recentActivity: DealActivityItem[] = activity
    .slice(0, DEAL_OVERVIEW_LIMITS.recentActivity)
    .map((entry) => ({
      id: entry.id,
      sentence: activitySentence({
        action: entry.action as ActivityAction,
        actor: entry.actor_name,
        targetType: "deal" as ActivityTargetType,
        targetLabel: entry.target_label,
      }),
      actor: entry.actor_name,
      at: entry.created_at,
    }));

  return {
    ok: true,
    data: {
      stageHistory,
      quotes,
      invoices,
      tasks: taskItems,
      visits: visitItems,
      recentActivity,
      openStages: openStages.data,
      showQuotes: features.hasQuotes,
      showInvoices: features.hasQuotes,
      showTasks: features.hasTasks,
      showVisits: features.hasCalendar,
    },
  };
}
