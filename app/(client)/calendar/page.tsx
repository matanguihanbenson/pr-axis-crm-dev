import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { AppointmentMonth } from "@/components/client/AppointmentMonth";
import { DaySide, WeekBand, WeekGrid } from "@/components/client/calendar/CalendarContent";
import { CopyButton } from "@/components/shared/CopyButton";
import { ClientPageFailure } from "@/components/shared/ClientFailure";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageHeader } from "@/components/shared/PageHeader";
import { ViewSwitcher } from "@/components/shared/ViewSwitcher";
import { Button } from "@/components/ui/Button";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession, getEnabledModuleIds } from "@/lib/auth/session";
import { listAppointments } from "@/lib/db/appointments";
import { getCalendarWeek, weekDayKeys } from "@/lib/db/calendar-content";
import { listContacts } from "@/lib/db/contacts";
import { getConnectionTokens } from "@/lib/db/connections";
import { getServerSupabase } from "@/lib/supabase/server";
import { info as appointmentInfo } from "@/features/appointment/info";
import { upcomingAppointments } from "@/features/appointment/schedule";
import {
  isDayKey,
  isMonthKey,
  monthKey,
  monthRange,
  shiftMonth,
  todayKey,
} from "@/lib/utils/calendar-week";
import { formatMonth } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Calendar" };

const UPCOMING_LIMIT = 5;

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; month?: string; day?: string }>;
}) {
  const session = await getClientSession();
  if (!session.ok) return <ClientPageFailure error={session.error} />;

  const { tenant } = session.data;
  const supabase = await getServerSupabase();
  if (!supabase) {
    return <ClientPageFailure error={{ code: "CRM_CONFIG_MISSING" }} />;
  }

  const tenantId = tenant.id;
  await requireFeatureEnabled(tenantId, "appointment", "calendar");

  const params = await searchParams;
  const view = params.view === "month" ? "month" : "week";
  const month = isMonthKey(params.month) ? params.month : monthKey();
  const timeZone = tenant.timezone ?? "Asia/Manila";
  const today = todayKey();
  const dayKeys = weekDayKeys(new Date(), timeZone);
  const selectedKey = isDayKey(params.day) && dayKeys.includes(params.day) ? params.day : dayKeys[0];

  const [calendarTokens, enabled] = await Promise.all([
    getConnectionTokens({ kind: "tenant", tenantId }, "google"),
    getEnabledModuleIds(tenantId),
  ]);

  // Booking off means the public page returns not-found, so the page never
  // offers a link to it, even though the stored link stays in the database.
  const bookingOpen = enabled.includes("booking_page");
  const bookingHref = bookingOpen && tenant.booking_link ? `/booking/${tenant.slug}` : null;

  const week = await getCalendarWeek(
    supabase,
    tenantId,
    timeZone,
    dayKeys,
    tenant.business_hours,
    tenant.booking_slot_minutes,
    selectedKey ?? null,
  );
  if (!week.ok) {
    return <ClientPageFailure error={week.error} tenantId={tenantId} module="appointment" />;
  }

  let monthView: React.ReactNode = null;
  if (view === "month") {
    const range = monthRange(month);
    const [appointments, contacts] = await Promise.all([
      listAppointments(supabase, tenantId, { from: range.from, to: range.to }),
      listContacts(supabase, tenantId),
    ]);
    if (!appointments.ok)
      return <ClientPageFailure error={appointments.error} tenantId={tenantId} module="appointment" />;
    if (!contacts.ok) return <ClientPageFailure error={contacts.error} tenantId={tenantId} />;

    const names = new Map(contacts.data.map((contact) => [contact.id, contact.name]));
    let pool = appointments.data;
    if (upcomingAppointments(pool, today, UPCOMING_LIMIT).length < UPCOMING_LIMIT) {
      const next = monthRange(shiftMonth(month, 1));
      const extra = await listAppointments(supabase, tenantId, { from: next.from, to: next.to });
      if (!extra.ok)
        return <ClientPageFailure error={extra.error} tenantId={tenantId} module="appointment" />;
      pool = [...pool, ...extra.data];
    }
    const monthHref = (value: string) => `/calendar?view=month&month=${value}`;
    monthView = (
      <AppointmentMonth
        month={month}
        monthNav={
          <div className="mb-3 flex items-center gap-2">
            <Button
              size="sm"
              href={monthHref(shiftMonth(month, -1))}
              aria-label="Previous month"
              iconOnly
              icon={<ChevronLeft className="size-4" aria-hidden />}
            />
            <h2 className="min-w-0 flex-1 text-center text-sm font-semibold text-ink">
              {formatMonth(month)}
            </h2>
            <Button
              size="sm"
              href={monthHref(shiftMonth(month, 1))}
              aria-label="Next month"
              iconOnly
              icon={<ChevronRight className="size-4" aria-hidden />}
            />
          </div>
        }
        appointments={appointments.data}
        upcoming={upcomingAppointments(pool, today, UPCOMING_LIMIT)}
        names={names}
        timeZone={timeZone}
        initialOpenDay={
          isDayKey(params.day) && params.day.startsWith(`${month}-`) ? params.day : undefined
        }
        bookingHref={bookingHref}
        bookingLink={tenant.booking_link}
        weekHref="/calendar"
      />
    );
  }

  return (
    <>
      <PageHeader
        title="Calendar"
        description={
          view === "week" ? "The next seven days of bookings." : "Your bookings for the month."
        }
        info={<InfoPopover title={appointmentInfo.title} label="Calendar" body={appointmentInfo.body} />}
        actions={
          <>
            <ViewSwitcher
              label="Calendar view"
              items={[
                { value: "week", label: "Week", href: "/calendar", isActive: view === "week" },
                {
                  value: "month",
                  label: "Month",
                  href: `/calendar?view=month&month=${month}`,
                  isActive: view === "month",
                },
              ]}
            />
            <Button size="sm" href={view === "month" ? "/calendar" : "/calendar"}>
              Today
            </Button>
            {bookingOpen && tenant.booking_link ? (
              <CopyButton value={tenant.booking_link} label="Copy booking link" />
            ) : null}
          </>
        }
      />

      {calendarTokens === null ? (
        <div className="mb-4 flex flex-wrap items-center gap-2 text-sm text-muted">
          <span>Connect your calendar to sync bookings.</span>
          <Button size="sm" href="/settings">
            Connect
          </Button>
        </div>
      ) : (
        <p className="mb-4 text-sm text-muted">
          Google Calendar connected.{" "}
          <Link href="/settings" className="text-ink underline underline-offset-2">
            Open Settings, Connections
          </Link>
        </p>
      )}

      {view === "month" ? (
        monthView
      ) : (
        <>
          <WeekBand week={week.data.week} />
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
            <div className="min-w-0">
              <WeekGrid
                week={week.data.week}
                selectedKey={selectedKey ?? null}
                baseHref="/calendar"
              />
            </div>
            {week.data.selected ? (
              <div className="min-w-0">
                <DaySide day={week.data.selected} />
              </div>
            ) : null}
          </div>
        </>
      )}
    </>
  );
}
