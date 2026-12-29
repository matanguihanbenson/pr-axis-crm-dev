import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { z } from "zod";
import { dateInZone, wallClockValue, zonedTimeToUtc } from "@/lib/booking";
import { VisitDialog } from "@/components/client/VisitDialog";
import { CalendarMonthView } from "@/components/client/calendar/CalendarMonthView";
import { CalendarTodayButton } from "@/components/client/calendar/CalendarTodayButton";
import { WeekAgenda } from "@/components/client/calendar/CalendarContent";
import { CopyButton } from "@/components/shared/CopyButton";
import { ClientPageFailure } from "@/components/shared/ClientFailure";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageHeader } from "@/components/shared/PageHeader";
import { ViewSwitcher } from "@/components/shared/ViewSwitcher";
import { Button } from "@/components/ui/Button";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession, getEnabledFeatureKeys, getEnabledModuleIds } from "@/lib/auth/session";
import { canSeeMoney } from "@/lib/auth/roles";
import { calendarMarkerOptions } from "@/lib/calendar-markers";
import { getVisitForEdit } from "@/lib/db/appointments";
import { getCalendarMonthData } from "@/lib/db/calendar-month";
import { getCalendarWeek, weekDayKeys } from "@/lib/db/calendar-content";
import { listContacts } from "@/lib/db/contacts";
import { followUpAssignees } from "@/lib/db/follow-up";
import { listActiveServices } from "@/lib/db/services";
import { getConnectionTokens } from "@/lib/db/connections";
import { ensureCalendarSecret } from "@/lib/db/calendar-feed";
import { PhoneCalendarCard } from "@/components/client/calendar/PhoneCalendarCard";
import { getServerSupabase } from "@/lib/supabase/server";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { info as appointmentInfo } from "@/features/appointment/info";
import { isCalendarMonth, type CalendarMonthData } from "@/lib/calendar-month";
import { isDayKey } from "@/lib/utils/calendar-week";
import { workWords } from "@/lib/visit-words";
import { workMethodFormValues } from "@/lib/visit-method";

export const metadata: Metadata = { title: "Calendar" };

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

  const { tenant, role } = session.data;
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
  const month = isCalendarMonth(params.month) ? params.month : today.slice(0, 7);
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
  const editId = z.uuid().safeParse(params.edit).success ? (params.edit as string) : null;

  const admin = getAdminSupabase();
  const calendarSecret = admin ? await ensureCalendarSecret(admin, tenantId) : null;
  if (calendarSecret && !calendarSecret.ok) {
    return <ClientPageFailure error={calendarSecret.error} tenantId={tenantId} module="appointment" />;
  }
  const requestHeaders = await headers();
  const origin = `${requestHeaders.get("x-forwarded-proto") ?? "http"}://${requestHeaders.get("host") ?? "localhost"}`;

  const [calendarTokens, enabled, enabledFeatures] = await Promise.all([
    getConnectionTokens({ kind: "tenant", tenantId }, "google"),
    getEnabledModuleIds(tenantId),
    getEnabledFeatureKeys(tenantId),
  ]);
  const markerOptions = calendarMarkerOptions({
    canSeeMoney: canSeeMoney(role),
    currency: tenant.currency_code ?? null,
    enabledFeatures,
  });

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

  let monthData: CalendarMonthData | null = null;
  if (view === "month") {
    const loaded = await getCalendarMonthData(supabase, tenantId, month, today, markerOptions);
    if (!loaded.ok) {
      return <ClientPageFailure error={loaded.error} tenantId={tenantId} module="appointment" />;
    }
    monthData = loaded.data;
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

  const monthView =
    view === "month" && monthData ? (
      <CalendarMonthView
        initialMonth={month}
        initialData={monthData}
        today={today}
        timeZone={timeZone}
        bookingHref={bookingHref}
        bookingLink={tenant.booking_link}
        initialOpenDay={
          isDayKey(params.day) && params.day.startsWith(`${month}-`) ? params.day : undefined
        }
        workWord={tenant.work_word}
        dialog={
          formOpen && formData
            ? {
                visit: editingVisit,
                contacts: formData.contacts,
                services: formData.services,
                people: formData.people,
                defaultStartsAt: `${selectedKey ?? today}T09:00`,
              }
            : null
        }
      />
    ) : null;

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
            {view === "month" ? (
              <CalendarTodayButton
                href={`/calendar?view=month&month=${today.slice(0, 7)}&day=${today}`}
                month={today.slice(0, 7)}
                day={today}
              />
            ) : (
              <Button size="sm" href="/calendar">
                Today
              </Button>
            )}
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

      {calendarSecret?.ok ? (
        <div className="mt-4">
          <PhoneCalendarCard secret={calendarSecret.data} origin={origin} />
        </div>
      ) : null}

      {view === "week" && formOpen && formData ? (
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
