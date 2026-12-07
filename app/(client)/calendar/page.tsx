import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { AppointmentMonth } from "@/components/client/AppointmentMonth";
import { AppointmentWeek } from "@/components/client/AppointmentWeek";
import { CopyButton } from "@/components/shared/CopyButton";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageHeader } from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/Button";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession, getEnabledModuleIds } from "@/lib/auth/session";
import { listAppointments } from "@/lib/db/appointments";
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
  weekRange,
} from "@/lib/utils/calendar-week";
import { cn } from "@/lib/utils/cn";
import { formatMonth } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Calendar" };

const UPCOMING_LIMIT = 5;

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; month?: string; day?: string }>;
}) {
  const session = await getClientSession();
  if (!session.ok) return <ErrorBox error={session.error} />;

  const { tenant, role } = session.data;
  const supabase = await getServerSupabase();
  if (!supabase) {
    return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} showCode={role === "praxis_admin"} />;
  }

  const tenantId = tenant.id;
  await requireFeatureEnabled(tenantId, "appointment", "calendar");

  const params = await searchParams;
  const view = params.view === "week" ? "week" : "month";
  const month = isMonthKey(params.month) ? params.month : monthKey();
  const week = view === "week" ? weekRange() : null;
  const range = week ?? monthRange(month);

  const [appointments, contacts] = await Promise.all([
    listAppointments(supabase, tenantId, { from: range.from, to: range.to }),
    listContacts(supabase, tenantId),
  ]);

  if (!appointments.ok) return <ErrorBox error={appointments.error} />;
  if (!contacts.ok) return <ErrorBox error={contacts.error} />;

  const names = new Map(contacts.data.map((contact) => [contact.id, contact.name]));

  const [calendarTokens, enabled] = await Promise.all([
    getConnectionTokens({ kind: "tenant", tenantId }, "google"),
    getEnabledModuleIds(tenantId),
  ]);

  // Booking off means the public page returns not-found, so the page never
  // offers a link to it, even though the stored link stays in the database.
  const bookingOpen = enabled.includes("booking_page");
  const timeZone = tenant.timezone ?? undefined;
  const bookingHref = bookingOpen && tenant.booking_link ? `/booking/${tenant.slug}` : null;
  const openDay = isDayKey(params.day) && params.day.startsWith(`${month}-`) ? params.day : undefined;

  let upcoming: typeof appointments.data = [];
  if (!week) {
    let pool = appointments.data;
    if (upcomingAppointments(pool, todayKey(), UPCOMING_LIMIT).length < UPCOMING_LIMIT) {
      const next = monthRange(shiftMonth(month, 1));
      const extra = await listAppointments(supabase, tenantId, { from: next.from, to: next.to });
      if (!extra.ok) return <ErrorBox error={extra.error} />;
      pool = [...pool, ...extra.data];
    }
    upcoming = upcomingAppointments(pool, todayKey(), UPCOMING_LIMIT);
  }

  const monthHref = (value: string) => `/calendar?view=month&month=${value}`;

  const viewToggle = (
    <div className="flex items-center rounded-control border border-hairline p-0.5">
      {(["month", "week"] as const).map((value) => (
        <Link
          key={value}
          href={value === "month" ? monthHref(month) : "/calendar?view=week"}
          aria-current={view === value ? "page" : undefined}
          className={cn(
            "rounded-control px-2.5 py-1 text-xs",
            view === value ? "bg-raised text-ink" : "text-muted hover:text-ink",
          )}
        >
          {value === "month" ? "Month" : "Week"}
        </Link>
      ))}
    </div>
  );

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
            {viewToggle}
            <Button size="sm" href={view === "week" ? "/calendar?view=week" : "/calendar"}>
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
          <Link href="/settings" className="text-ink underline underline-offset-2">
            Open Settings, Connections
          </Link>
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

      {week ? (
        <AppointmentWeek
          weekStart={week.start}
          appointments={appointments.data}
          names={names}
          timeZone={timeZone}
        />
      ) : (
        <>
          <div className="mb-4 flex items-center gap-2">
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

          <AppointmentMonth
            month={month}
            appointments={appointments.data}
            upcoming={upcoming}
            names={names}
            timeZone={timeZone}
            initialOpenDay={openDay}
            bookingHref={bookingHref}
            bookingLink={tenant.booking_link}
            weekHref="/calendar?view=week"
          />
        </>
      )}
    </>
  );
}
