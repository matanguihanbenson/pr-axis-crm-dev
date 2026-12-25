import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { canSeeMoney } from "@/lib/auth/roles";
import { dateInZone } from "@/lib/booking";
import { featureKey } from "@/lib/modules";
import {
  buildNeedsToday,
  firstVisitTime,
  type NeedsTodayData,
} from "@/lib/dashboard-needs-today";
import {
  getNeedsYouToday,
  type NeedsYouSnapshot,
} from "./dashboard-today";
import { countQuotesWaiting } from "./quotes";
import { listTasks } from "./tasks";
import type { Result } from "./result";
import type { Role } from "./types";

export type DashboardNeedsTodayInput = {
  enabledModuleIds: readonly string[];
  enabledFeatureKeys: readonly string[];
  timeZone: string;
  now?: Date;
  currency?: string | null;
  userId: string;
  role: Role;
  needsYou?: Promise<NeedsYouSnapshot>;
};

type TaskCountRows = { rows: Array<{ due_date: string }>; total: number };

/**
 * The Dashboard "What needs you today" strip. Every count reuses the helper
 * that owns its rule: overdue invoices and today's visits from
 * `getNeedsYouToday`, waiting quotes from `countQuotesWaiting`, and tasks due
 * today or late from `listTasks`. The Dashboard page passes the same
 * `getNeedsYouToday` promise it already uses, so nothing is read twice.
 */
export async function getDashboardNeedsToday(
  supabase: SupabaseClient,
  tenantId: string,
  input: DashboardNeedsTodayInput,
): Promise<Result<NeedsTodayData>> {
  const now = input.now ?? new Date();
  const today = dateInZone(now, input.timeZone);
  const coreOn = input.enabledModuleIds.includes("core_crm");
  const quotesOn = input.enabledFeatureKeys.includes(featureKey("core_crm", "quotes"));
  const tasksOn = coreOn && input.enabledFeatureKeys.includes(featureKey("core_crm", "tasks"));
  const appointmentsOn = input.enabledFeatureKeys.includes(
    featureKey("appointment", "calendar"),
  );
  const moneyOn = canSeeMoney(input.role);
  const invoicesOn = quotesOn && moneyOn;

  const needsYou =
    input.needsYou ??
    getNeedsYouToday(
      supabase,
      tenantId,
      input.enabledModuleIds,
      input.enabledFeatureKeys,
      input.timeZone,
      now,
      input.currency ?? null,
      input.userId,
    );

  const quotesTask: Promise<Result<number>> = quotesOn
    ? countQuotesWaiting(supabase, tenantId, today)
    : Promise.resolve({ ok: true, data: 0 });
  const tasksTask: Promise<Result<TaskCountRows>> = tasksOn
    ? listTasks(supabase, tenantId, {
        page: 1,
        dueOnOrBefore: today,
        ownerId: input.role === "client_user" ? input.userId : undefined,
      })
    : Promise.resolve({ ok: true, data: { rows: [], total: 0 } });

  const [quotesResult, tasksResult, snapshot] = await Promise.all([
    quotesTask,
    tasksTask,
    needsYou,
  ]);

  if (quotesOn && !quotesResult.ok) return quotesResult;
  if (tasksOn && !tasksResult.ok) return tasksResult;
  if (invoicesOn && !snapshot.overdue.ok) return snapshot.overdue;
  if (appointmentsOn && !snapshot.visits.ok) return snapshot.visits;

  const overdueCounts = snapshot.overdue.ok
    ? {
        count: snapshot.overdue.data.count,
        oldestDaysLate: snapshot.overdue.data.oldestDaysLate,
      }
    : { count: 0, oldestDaysLate: null };
  const visits = snapshot.visits.ok ? snapshot.visits.data : null;
  const tasks = tasksResult.ok ? tasksResult.data : { rows: [], total: 0 };

  return {
    ok: true,
    data: buildNeedsToday({
      today,
      role: input.role,
      enabled: {
        invoices: quotesOn,
        quotes: quotesOn,
        tasks: tasksOn,
        appointments: appointmentsOn,
      },
      counts: {
        invoices: overdueCounts,
        quotes: { count: quotesResult.ok ? quotesResult.data : 0 },
        tasks: {
          count: tasks.total,
          oldestDueDate: tasks.rows[0]?.due_date ?? null,
        },
        appointments: {
          count: visits?.todayCount ?? 0,
          firstTime: firstVisitTime(visits?.today[0]?.detail),
        },
      },
    }),
  };
}
