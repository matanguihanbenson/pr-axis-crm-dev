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
import {
  BOOKING_PAGE_SIZE,
  countAppointments,
  listAppointments,
} from "@/lib/db/appointments";
import { listContactNames } from "@/lib/db/contacts";
import type { AppointmentStatus } from "@/lib/db/types";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Booking and Appointments" };

const BOOKING_STATUSES: AppointmentStatus[] = ["booked", "confirmed", "cancelled"];

export default async function ClientBookingPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const session = await getClientSession();
  if (!session.ok) return <ErrorBox error={session.error} />;

  const { tenant, role } = session.data;
  await requireModuleEnabled(tenant.id, "booking_page");

  const supabase = await getServerSupabase();
  if (!supabase) return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} />;

  const params = await searchParams;
  const requestedPage = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const counted = await countAppointments(supabase, tenant.id, BOOKING_STATUSES);
  if (!counted.ok) return <ErrorBox error={counted.error} />;

  const pages = Math.max(1, Math.ceil(counted.data / BOOKING_PAGE_SIZE));
  const page = Math.min(requestedPage, pages);
  const appointments = await listAppointments(supabase, tenant.id, undefined, {
    limit: BOOKING_PAGE_SIZE,
    offset: (page - 1) * BOOKING_PAGE_SIZE,
    statuses: BOOKING_STATUSES,
    newestFirst: true,
  });
  if (!appointments.ok) return <ErrorBox error={appointments.error} />;

  const listed = appointments.data;
  const pageHref = (target: number) =>
    target > 1 ? `/booking?page=${target}` : "/booking";
  const contacts = await listContactNames(
    supabase,
    tenant.id,
    listed.map((appointment) => appointment.contact_id),
  );
  if (!contacts.ok) return <ErrorBox error={contacts.error} />;

  const names = new Map(contacts.data.map((contact) => [contact.id, contact.name]));
  const canWrite = can(role, "settings.write");
  const settings = bookingSettingsFrom(tenant);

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
        actions={
          canWrite ? (
            <BookingSettingsPanel
              values={settings}
              businessAddress={tenant.business_address}
            />
          ) : undefined
        }
      />

      <BookingSettingsSummary values={settings} />

      <BookingAppointments
        appointments={listed}
        names={names}
        timeZone={tenant.timezone ?? undefined}
        total={counted.data}
        page={page}
        pages={pages}
        pageSize={BOOKING_PAGE_SIZE}
        pageHref={pageHref}
      />
    </>
  );
}
