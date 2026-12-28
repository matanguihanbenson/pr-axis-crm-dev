import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, CardBody } from "@/components/ui/Card";
import { MoneyCalendarGrid } from "@/components/client/money/MoneyCalendarGrid";
import { canSeeMoney, isClientRole } from "@/lib/auth/roles";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession } from "@/lib/auth/session";
import { dateInZone } from "@/lib/booking";
import { getMoneyCalendar } from "@/lib/db/money-calendar";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import {
  MONEY_CALENDAR,
  buildCalendarGrid,
  calendarComparison,
  calendarMonth,
  calendarTotals,
  moneyCalendarEmpty,
  moneyCalendarNothingToCompare,
  parseCalendarMonthKey,
  shiftMonthKey,
} from "@/lib/money-calendar";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Money calendar" };

function monthHref(key: string, todayKey: string): string {
  return key === todayKey ? "/money-calendar" : `/money-calendar?month=${key}`;
}

export default async function MoneyCalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const session = await getClientSession();
  if (!session.ok) {
    const failure = await logPageFailure(
      session.error instanceof AppError ? session.error : new AppError("CRM_PAGE_LOAD_FAILED"),
      { module: "reports" },
    );
    return <PageError failure={failure} />;
  }

  const { tenant, role } = session.data;
  if (!isClientRole(role)) notFound();
  await requireFeatureEnabled(tenant.id, "core_crm", "quotes");

  const supabase = await getServerSupabase();
  if (!supabase) {
    return (
      <PanelError
        failure={await logPageFailure(new AppError("CRM_CONFIG_MISSING"), {
          tenantId: tenant.id,
          module: "reports",
        })}
      />
    );
  }

  const params = await searchParams;
  const today = dateInZone(new Date(), tenant.timezone ?? "Asia/Manila");
  const todayKey = today.slice(0, 7);
  const key = parseCalendarMonthKey(params.month, today);
  const month = calendarMonth(key);
  const lastMonthKey = shiftMonthKey(key, -1);
  const lastMonth = calendarMonth(lastMonthKey);
  const header = (
    <PageHeader title={MONEY_CALENDAR.title} description={MONEY_CALENDAR.description} />
  );

  if (!canSeeMoney(role)) {
    return (
      <>
        {header}
        <Card>
          <CardBody>
            <p className="text-sm text-muted">{MONEY_CALENDAR.noMoney}</p>
          </CardBody>
        </Card>
      </>
    );
  }

  const [events, lastEvents] = await Promise.all([
    getMoneyCalendar(supabase, tenant.id, month, tenant.currency_code ?? null),
    getMoneyCalendar(supabase, tenant.id, lastMonth, tenant.currency_code ?? null),
  ]);
  if (!events.ok) {
    return (
      <PanelError
        failure={await logPageFailure(events.error, { tenantId: tenant.id, module: "reports" })}
      />
    );
  }
  if (!lastEvents.ok) {
    return (
      <PanelError
        failure={await logPageFailure(lastEvents.error, { tenantId: tenant.id, module: "reports" })}
      />
    );
  }

  const currency = tenant.currency_code ?? "USD";
  const cells = buildCalendarGrid(month, events.data, currency);
  const totals = calendarTotals(events.data, currency);
  const empty = moneyCalendarEmpty(totals);
  const comparisons = calendarComparison(events.data, lastEvents.data, currency);
  const nothingToCompare = moneyCalendarNothingToCompare(events.data, lastEvents.data);

  const arrowClass =
    "touch-target inline-flex min-h-11 min-w-11 items-center justify-center rounded-[4px] border border-hairline bg-surface text-ink hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

  return (
    <>
      {header}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Link
              href={monthHref(shiftMonthKey(key, -1), todayKey)}
              aria-label={MONEY_CALENDAR.previous}
              className={arrowClass}
            >
              <ChevronLeft className="size-4" aria-hidden />
            </Link>
            <h2 className="inline-flex items-center gap-2 text-base font-semibold text-ink">
              <CalendarDays className="size-4 text-muted" aria-hidden />
              {month.label}
            </h2>
            <Link
              href={monthHref(shiftMonthKey(key, 1), todayKey)}
              aria-label={MONEY_CALENDAR.next}
              className={arrowClass}
            >
              <ChevronRight className="size-4" aria-hidden />
            </Link>
          </div>
          {key !== todayKey ? (
            <Link
              href={monthHref(todayKey, todayKey)}
              className="touch-target inline-flex min-h-11 items-center text-sm font-medium text-accent underline-offset-2 hover:underline focus-visible:underline"
            >
              {MONEY_CALENDAR.thisMonth}
            </Link>
          ) : null}
        </div>

        <MoneyCalendarGrid month={month} cells={cells} />

        <section aria-label={month.label} className="space-y-2">
          {empty ? (
            <p className="text-sm text-muted">{MONEY_CALENDAR.empty}</p>
          ) : (
            totals.map((row) => (
              <div key={row.currency} className="space-y-1">
                {totals.length > 1 ? (
                  <p className="text-xs font-semibold text-ink">{row.currency}</p>
                ) : null}
                {row.lines.map((line) => (
                  <p key={line} className="text-sm tabular-nums text-ink">
                    {line}
                  </p>
                ))}
              </div>
            ))
          )}
        </section>

        <section aria-label={MONEY_CALENDAR.compare.title} className="space-y-2 border-t border-hairline pt-4">
          <h2 className="text-base font-semibold text-ink">{MONEY_CALENDAR.compare.title}</h2>
          {nothingToCompare ? (
            <p className="text-sm text-muted">{MONEY_CALENDAR.compare.empty}</p>
          ) : (
            comparisons.map((row) => (
              <div key={row.currency} className="space-y-1">
                {comparisons.length > 1 ? (
                  <p className="text-xs font-semibold text-ink">{row.currency}</p>
                ) : null}
                {row.lines.map((line) => (
                  <p key={line} className="text-sm tabular-nums text-ink wrap-anywhere">
                    {line}
                  </p>
                ))}
                <p className="text-sm text-ink wrap-anywhere">{row.spendingLine}</p>
              </div>
            ))
          )}
        </section>
      </div>
    </>
  );
}
