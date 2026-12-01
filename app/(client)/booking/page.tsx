import type { Metadata } from "next";
import { BookingAppointments } from "@/components/client/BookingAppointments";
import { BookingSettingsPanel } from "@/components/client/BookingSettingsPanel";
import { BookingSettingsSummary } from "@/components/client/BookingSettingsSummary";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageHeader } from "@/components/shared/PageHeader";
import { info as bookingInfo } from "@/features/booking_page/info";
import { requireModuleEnabled } from "@/lib/auth/modules";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { bookingSettingsFrom } from "@/lib/booking";
import { listAppointments } from "@/lib/db/appointments";
import { listContactNames } from "@/lib/db/contacts";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Booking and Appointments" };

export default async function ClientBookingPage() {
  const session = await getClientSession();
  if (!session.ok) return <ErrorBox error={session.error} />;

  const { tenant, role } = session.data;
  await requireModuleEnabled(tenant.id, "booking_page");

  const supabase = await getServerSupabase();
  if (!supabase) return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} />;

  const appointments = await listAppointments(supabase, tenant.id, undefined, {
    limit: 50,
    statuses: ["booked", "confirmed", "cancelled"],
    newestFirst: true,
  });
  if (!appointments.ok) return <ErrorBox error={appointments.error} />;

  const listed = appointments.data;
  const contacts = await listContactNames(
    supabase,
    tenant.id,
    listed.map((appointment) => appointment.contact_id),
  );
  if (!contacts.ok) return <ErrorBox error={contacts.error} />;

  const names = new Map(contacts.data.map((contact) => [contact.id, contact.name]));
  const canWrite = can(role, "settings.write");

  return (
    <>
      <PageHeader
        title="Booking and Appointments"
        description="Your bookings and the rules your public booking page follows."
        info={
          <InfoPopover
            title={bookingInfo.title}
            label="Booking and Appointments"
            body={bookingInfo.body}
          />
        }
        actions={canWrite ? <BookingSettingsPanel tenant={tenant} /> : undefined}
      />

      <BookingSettingsSummary values={bookingSettingsFrom(tenant)} />

      <BookingAppointments
        appointments={listed}
        names={names}
        timeZone={tenant.timezone ?? undefined}
      />
    </>
  );
}
