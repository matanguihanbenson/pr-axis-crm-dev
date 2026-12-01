import type { Metadata } from "next";
import Link from "next/link";
import { AppointmentWeek } from "@/components/client/AppointmentWeek";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession } from "@/lib/auth/session";
import { listAppointments } from "@/lib/db/appointments";
import { listContacts } from "@/lib/db/contacts";
import { getServerSupabase } from "@/lib/supabase/server";
import { getConnectionTokens } from "@/lib/db/connections";
import { info as appointmentInfo } from "@/features/appointment/info";
import { weekRange } from "@/lib/utils/calendar-week";

export const metadata: Metadata = { title: "Calendar" };

export default async function CalendarPage() {
  const session = await getClientSession();
  if (!session.ok) return <ErrorBox error={session.error} />;

  const { tenant, role } = session.data;
  const supabase = await getServerSupabase();
  if (!supabase) {
    return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} showCode={role === "praxis_admin"} />;
  }

  const tenantId = tenant.id;
  await requireFeatureEnabled(tenantId, "appointment", "calendar");

  const range = weekRange();
  const [appointments, contacts] = await Promise.all([
    listAppointments(supabase, tenantId, { from: range.from, to: range.to }),
    listContacts(supabase, tenantId),
  ]);

  if (!appointments.ok) return <ErrorBox error={appointments.error} />;
  if (!contacts.ok) return <ErrorBox error={contacts.error} />;

  const names = new Map(contacts.data.map((contact) => [contact.id, contact.name]));

  const calendarTokens = await getConnectionTokens(
    { kind: "tenant", tenantId },
    "google",
  );

  const timeZone = tenant.timezone ?? undefined;

  return (
    <>
      <PageHeader
        title="Calendar"
        description="The next seven days of bookings."
        info={<InfoPopover title={appointmentInfo.title} label="Calendar" body={appointmentInfo.body} />}
      />

      {calendarTokens === null ? (
        <p className="mb-4 text-sm text-muted">
          Connect your calendar to sync bookings.{" "}
          <Link href="/settings" className="text-ink underline underline-offset-2">
            Open Settings, Connections
          </Link>
        </p>
      ) : null}

      <AppointmentWeek
        weekStart={range.start}
        appointments={appointments.data}
        names={names}
        timeZone={timeZone}
      />
    </>
  );
}
