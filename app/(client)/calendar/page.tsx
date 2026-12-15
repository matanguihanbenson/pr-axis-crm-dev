import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { dateInZone, wallClockValue, zonedTimeToUtc } from "@/lib/booking";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { AppointmentMonth } from "@/components/client/AppointmentMonth";
import { VisitDialog } from "@/components/client/VisitDialog";
import { WeekAgenda } from "@/components/client/calendar/CalendarContent";
import { CopyButton } from "@/components/shared/CopyButton";
import { ClientPageFailure } from "@/components/shared/ClientFailure";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageHeader } from "@/components/shared/PageHeader";
import { ViewSwitcher } from "@/components/shared/ViewSwitcher";
import { Button } from "@/components/ui/Button";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession, getEnabledModuleIds } from "@/lib/auth/session";
import { getVisitForEdit, listAppointments } from "@/lib/db/appointments";
import { getCalendarWeek, weekDayKeys } from "@/lib/db/calendar-content";
import { listContacts } from "@/lib/db/contacts";
import { followUpAssignees } from "@/lib/db/follow-up";
import { listActiveServices } from "@/lib/db/services";
import { getConnectionTokens } from "@/lib/db/connections";
import { getServerSupabase } from "@/lib/supabase/server";
import { info as appointmentInfo } from "@/features/appointment/info";
import { upcomingAppointments } from "@/features/appointment/schedule";
import {
  isDayKey,
  isMonthKey,
  monthRange,
  shiftMonth,
} from "@/lib/utils/calendar-week";
import { formatMonth } from "@/lib/utils/format";
import { workWords } from "@/lib/visit-words";
import { workMethodFormValues } from "@/lib/visit-method";

export const metadata: Metadata = { title: "Calendar" };

const UPCOMING_LIMIT = 5;

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<{
    view?: string;
    month?: string;
    day?: string;
    week?: string;
    new?: string;
    edit?: string;
  }>;
}) {
  const session = await getClientSession();
  if (!session.ok) return <ClientPageFailure error={session.error} />;

  const { tenant } = session.data;
  const words = workWords(tenant.work_word);
  const supabase = await getServerSupabase();
  if (!supabase) {
    return <ClientPageFailure error={{ code: "CRM_CONFIG_MISSING" }} />;
  }

  const tenantId = tenant.id;
  await requireFeatureEnabled(tenantId, "appointment", "calendar");

  const params = await searchParams;
  const view = params.view === "month" ? "month" : "week";
  const timeZone = tenant.timezone ?? "Asia/Manila";
  const now = new Date();
  const today = dateInZone(now, timeZone);
  const month = isMonthKey(params.month) ? params.month : today.slice(0, 7);
  const weekStart = z.iso.date().catch(today).parse(params.week);
  const dayKeys = weekDayKeys(zonedTimeToUtc(weekStart, "12:00", timeZone), timeZone);
  const selectedKey = isDayKey(params.day) && dayKeys.includes(params.day) ? params.day : dayKeys[0];

  // The calendar keeps its own place in the URL, so the visit form opens over
  // the same day and closes back to it.
  const calendarParams = new URLSearchParams();
  if (view === "month") {
    calendarParams.set("view", "month");
    calendarParams.set("month", month);
    if (params.day) calendarParams.set("day", params.day);
  } else {
    calendarParams.set("week", weekStart);
    calendarParams.set("day", selectedKey ?? today);
  }
  const calendarHref = (extra: Record<string, string> = {}) => {
    const next = new URLSearchParams(calendarParams);
    for (const [key, value] of Object.entries(extra)) next.set(key, value);
    return `/calendar?${next.toString()}`;
  };
  const closeHref = calendarHref();
  const addHref = calendarHref({ new: "1" });
  const editHref = (id: string) => calendarHref({ edit: id });
  const editId = z.uuid().safeParse(params.edit).success ? (params.edit as string) : null;

  const [calendarTokens, enabled] = await Promise.all([
    getConnectionTokens({ kind: "tenant", tenantId }, "google"),
    getEnabledModuleIds(tenantId),
  ]);

  // Booking off means the public page returns not-found, so the page never
  // offers a link to it, even though the stored link stays in the database.
  const bookingOpen = enabled.includes("booking_page");
  const bookingHref = bookingOpen && tenant.booking_link ? `/booking/${tenant.slug}` : null;

  const week = view === "week" ? await getCalendarWeek(
    supabase,
    tenantId,
    timeZone,
    dayKeys,
    tenant.business_hours,
    tenant.booking_slot_minutes,
    selectedKey ?? null,
    now,
  ) : null;
  if (week && !week.ok) {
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
        editHref={editHref}
      />
    );
  }

  // The form is one more fact on the visit, so it opens over the calendar and
  // saves the whole visit in one press.
  let formOpen = params.new === "1";
  let editingVisit: {
    id: string;
    contactId: string;
    serviceId: string | null;
    startsAt: string;
    staffUserId: string | null;
    how: string;
    place: string;
    meetingLink: string;
    phoneNumber: string;
  } | null = null;
  if (editId) {
    const editing = await getVisitForEdit(supabase, tenantId, editId);
    if (editing.ok && editing.data) {
      const method = workMethodFormValues(editing.data.meetingMethod);
      formOpen = true;
      editingVisit = {
        id: editing.data.id,
        contactId: editing.data.contactId,
        serviceId: editing.data.serviceId,
        startsAt: wallClockValue(editing.data.startsAt, timeZone),
        staffUserId: editing.data.staffUserId,
        how: method.how,
        place: method.place,
        meetingLink: method.meetingLink,
        phoneNumber: method.phoneNumber,
      };
    }
  }
  let formData: {
    contacts: Array<{ id: string; name: string; phone: string | null }>;
    services: Array<{ id: string; name: string }>;
    people: Array<{ id: string; label: string }>;
  } | null = null;
  if (formOpen) {
    const [contacts, services, people] = await Promise.all([
      listContacts(supabase, tenantId),
      listActiveServices(supabase, tenantId),
      followUpAssignees(supabase),
    ]);
    if (!contacts.ok)
      return <ClientPageFailure error={contacts.error} tenantId={tenantId} module="appointment" />;
    if (!services.ok)
      return <ClientPageFailure error={services.error} tenantId={tenantId} module="appointment" />;
    if (!people.ok)
      return <ClientPageFailure error={people.error} tenantId={tenantId} module="appointment" />;
    formData = {
      contacts: contacts.data.map((contact) => ({ id: contact.id, name: contact.name, phone: contact.phone })),
      services: services.data.map((service) => ({ id: service.id, name: service.name })),
      people: people.data.map((person) => ({ id: person.id, label: person.label })),
    };
  }

  return (
    <>
      <PageHeader
        title="Calendar"
        description={
          view === "week" ? "Select a day to see bookings and availability." : "Your bookings for the month."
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
            <Button size="sm" variant="primary" href={addHref}>
              Add {words.lowerOne}
            </Button>
            <Button size="sm" href={view === "month" ? `/calendar?view=month&month=${today.slice(0, 7)}&day=${today}` : "/calendar"}>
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
          <Button size="sm" href="/settings?tab=connections">
            Connect
          </Button>
        </div>
      ) : (
        <p className="mb-4 text-sm text-muted">
          Google Calendar connected.{" "}
          <Link href="/settings?tab=connections" className="text-ink underline underline-offset-2">
            Open Settings, Connections
          </Link>
        </p>
      )}

      {week?.ok ? (
        <WeekAgenda
          week={week.data.week}
          selected={week.data.selected}
          canBook={bookingOpen}
          editable
          workWord={tenant.work_word}
        />
      ) : monthView}

      {formOpen && formData ? (
        <VisitDialog
          open
          visit={editingVisit}
          contacts={formData.contacts}
          services={formData.services}
          people={formData.people}
          defaultStartsAt={`${selectedKey ?? today}T09:00`}
          closeHref={closeHref}
          workWord={tenant.work_word}
        />
      ) : null}
    </>
  );
}
