import type { Metadata } from "next";
import { AppointmentWeek } from "@/components/client/AppointmentWeek";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireModuleEnabled } from "@/lib/auth/modules";
import { getClientSession } from "@/lib/auth/session";
import { listAppointments } from "@/lib/db/appointments";
import { listContacts } from "@/lib/db/contacts";
import { getServerSupabase } from "@/lib/supabase/server";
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
  await requireModuleEnabled(tenantId, "appointment");

  const range = weekRange();
  const [appointments, contacts] = await Promise.all([
    listAppointments(supabase, tenantId, { from: range.from, to: range.to }),
    listContacts(supabase, tenantId),
  ]);

  if (!appointments.ok) return <ErrorBox error={appointments.error} />;
  if (!contacts.ok) return <ErrorBox error={contacts.error} />;

  const names = new Map(contacts.data.map((contact) => [contact.id, contact.name]));

  const timeZone = tenant.timezone ?? undefined;

  return (
    <>
      <PageHeader
        title="Calendar"
        description="The next seven days of bookings."
        info={<InfoPopover title={appointmentInfo.title} label="Calendar" body={appointmentInfo.body} />}
      />

      <AppointmentWeek
        weekStart={range.start}
        appointments={appointments.data}
        names={names}
        timeZone={timeZone}
      />
    </>
  );
}
