import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { dateInZone } from "@/lib/booking";
import {
  TODAY_CARD_COPY,
  TODAY_CARD_LIMIT,
  todayCardRestLabel,
  type TodayCardData,
  type TodayCardGroup,
  type TodayCardGroupKey,
  type TodayCardRow,
} from "@/lib/dashboard-today-card";
import { invoiceMoneyWords } from "@/lib/invoice-words";
import { daysLateWords } from "@/lib/money-words";
import { featureKey } from "@/lib/modules";
import { elapsedMinutes, formatDuration } from "@/lib/time-entries";
import type { Role } from "./types";
import { getLeadsToAnswer } from "./leads";
import { profileNames } from "./profile-names";
import { getReportOwed, OWED_PAGE_SIZE } from "./reports-owed";
import { query, type Result } from "./result";
import { listTasks, taskDueWords } from "./tasks";
import { waitedWords } from "./dashboard-today";
import { listRunningTimers } from "./time-entries";

export type DashboardTodayCardInput = {
  enabledModuleIds: readonly string[];
  enabledFeatureKeys: readonly string[];
  timeZone: string;
  now?: Date;
  currency?: string | null;
  userId: string;
  role: Role;
};

type GroupRows = { total: number; rows: TodayCardRow[] };

function toGroup(key: TodayCardGroupKey, data: GroupRows): TodayCardGroup | null {
  if (data.total <= 0 || data.rows.length === 0) return null;
  const rest = Math.max(0, data.total - data.rows.length);
  return {
    key,
    title: TODAY_CARD_COPY.groups[key],
    href:
      key === "lateInvoices"
        ? TODAY_CARD_COPY.owedHref
        : key === "tasksDue"
          ? TODAY_CARD_COPY.tasksHref
          : key === "leadsToAnswer"
            ? TODAY_CARD_COPY.leadsHref
            : TODAY_CARD_COPY.timersHref,
    total: data.total,
    rows: data.rows,
    rest,
    restLabel: rest > 0 ? todayCardRestLabel(key, rest) : null,
  };
}

async function loadLateInvoices(
  supabase: SupabaseClient,
  tenantId: string,
  today: string,
  currency: string | null,
): Promise<Result<GroupRows>> {
  const result = await getReportOwed(supabase, tenantId, {
    today,
    limit: OWED_PAGE_SIZE,
  });
  if (!result.ok) return result;
  const rows = result.data.rows
    .filter((row) => row.daysLate > 0)
    .slice(0, TODAY_CARD_LIMIT)
    .map((row) => ({
      id: row.id,
      href: row.href,
      title: row.name?.trim() || TODAY_CARD_COPY.noCustomer,
      detail: `${invoiceMoneyWords(row.owedCents, currency)} · ${daysLateWords(row.daysLate)}`,
    }));
  return {
    ok: true,
    data: { total: result.data.lateCount, rows },
  };
}

async function loadTasksDue(
  supabase: SupabaseClient,
  tenantId: string,
  today: string,
  ownerId: string | null,
): Promise<Result<GroupRows>> {
  const result = await listTasks(supabase, tenantId, {
    page: 1,
    dueOnOrBefore: today,
    ownerId: ownerId ?? undefined,
  });
  if (!result.ok) return result;
  const rows = result.data.rows.slice(0, TODAY_CARD_LIMIT).map((task) => {
    const due = taskDueWords(task, today);
    return {
      id: task.id,
      href: `/tasks/${task.id}`,
      title: task.title,
      detail: `${task.project?.name ?? TODAY_CARD_COPY.noProject} · ${due === "Due today" ? "due today" : due}`,
    };
  });
  return {
    ok: true,
    data: { total: result.data.total, rows },
  };
}

async function loadLeadsToAnswer(
  supabase: SupabaseClient,
  tenantId: string,
  now: Date,
): Promise<Result<GroupRows>> {
  const result = await getLeadsToAnswer(supabase, tenantId, now);
  if (!result.ok) return result;
  return {
    ok: true,
    data: {
      total: result.data.total,
      rows: result.data.rows.map((row) => ({
        id: row.id,
        href: `/leads/${row.id}`,
        title: row.name,
        detail: waitedWords(row.since, now),
      })),
    },
  };
}

async function loadRunningTimers(
  supabase: SupabaseClient,
  tenantId: string,
  now: Date,
  userId: string | null,
): Promise<Result<GroupRows>> {
  const result = await listRunningTimers(supabase, tenantId, {
    userId: userId ?? undefined,
  });
  if (!result.ok) return result;
  const names = await profileNames(
    result.data
      .map((row) => row.createdBy)
      .filter((id): id is string => Boolean(id)),
  );
  const rows = result.data.map((row) => ({
    id: row.id,
    href: row.taskId
      ? `/tasks/${row.taskId}`
      : row.projectId
        ? `/projects/${row.projectId}`
        : TODAY_CARD_COPY.timersHref,
    title: row.taskTitle?.trim() || TODAY_CARD_COPY.noTask,
    detail: `${row.projectName?.trim() || TODAY_CARD_COPY.noProject} · ${(row.createdBy ? names.get(row.createdBy) : null) ?? TODAY_CARD_COPY.formerMember} · ${formatDuration(elapsedMinutes(row.startedAt, now))}`,
  }));
  return {
    ok: true,
    data: { total: rows.length, rows },
  };
}

function emptyRowResult(): Promise<Result<GroupRows>> {
  return Promise.resolve({ ok: true, data: { total: 0, rows: [] } });
}

/**
 * One reading for the Today card. The business and the viewer come from the
 * session on the server. Each group is skipped when its feature is off.
 */
export async function getDashboardTodayCard(
  supabase: SupabaseClient,
  tenantId: string,
  input: DashboardTodayCardInput,
): Promise<Result<TodayCardData>> {
  const now = input.now ?? new Date();
  const today = dateInZone(now, input.timeZone);
  const features = input.enabledFeatureKeys;
  const coreOn = input.enabledModuleIds.includes("core_crm");
  const invoicesOn = features.includes(featureKey("core_crm", "quotes"));
  const projectsOn = coreOn && features.includes(featureKey("core_crm", "projects"));
  const tasksOn = projectsOn && features.includes(featureKey("core_crm", "tasks"));
  const leadsOn = coreOn && features.includes(featureKey("core_crm", "leads"));
  const timersOn = projectsOn;
  const isStaff = input.role === "client_user";

  const [lateInvoices, tasksDue, leadsToAnswer, runningTimers] = await Promise.all([
    invoicesOn
      ? loadLateInvoices(supabase, tenantId, today, input.currency ?? null)
      : emptyRowResult(),
    tasksOn
      ? loadTasksDue(supabase, tenantId, today, isStaff ? input.userId : null)
      : emptyRowResult(),
    leadsOn ? loadLeadsToAnswer(supabase, tenantId, now) : emptyRowResult(),
    timersOn
      ? loadRunningTimers(supabase, tenantId, now, isStaff ? input.userId : null)
      : emptyRowResult(),
  ]);

  if (!lateInvoices.ok) return lateInvoices;
  if (!tasksDue.ok) return tasksDue;
  if (!leadsToAnswer.ok) return leadsToAnswer;
  if (!runningTimers.ok) return runningTimers;

  const groups = [
    toGroup("lateInvoices", lateInvoices.data),
    toGroup("tasksDue", tasksDue.data),
    toGroup("leadsToAnswer", leadsToAnswer.data),
    toGroup("runningTimers", runningTimers.data),
  ].filter((group): group is TodayCardGroup => group !== null);

  return { ok: true, data: { today, groups } };
}
