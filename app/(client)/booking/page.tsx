import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BookingAppointments } from "@/components/client/BookingAppointments";
import { BookingSettingsPanel } from "@/components/client/BookingSettingsPanel";
import { Notice } from "@/components/shared/ErrorBox";
import { ClientPageFailure } from "@/components/shared/ClientFailure";
import { Button } from "@/components/ui/Button";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageHeader } from "@/components/shared/PageHeader";
import { info as bookingInfo } from "@/features/booking_page/info";
import { requireModuleEnabled } from "@/lib/auth/modules";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { bookingSettingsFrom } from "@/lib/booking";
import {
  BOOKING_PAGE_SIZE,
  filteredBookings,
} from "@/lib/db/appointments";
import { bookingQuery, readBookingFilters } from "@/lib/booking-filters";
import { markNavLinkSeen } from "@/lib/db/nav-seen";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Booking and Appointments" };


export default async function ClientBookingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string,string | undefined>>;
}) {
  const session = await getClientSession();
  if (!session.ok) return <ClientPageFailure error={session.error} />;

  const { tenant, role } = session.data;
  await requireModuleEnabled(tenant.id, "booking_page");

  const supabase = await getServerSupabase();
  if (!supabase) return <ClientPageFailure error={{ code: "CRM_CONFIG_MISSING" }} />;
  await markNavLinkSeen(supabase, tenant.id, "booking");

  const params = await searchParams;
  const requestedPage = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const filters = readBookingFilters(params);
  const pageHref = (page:number) => "/booking"+bookingQuery(filters,page);
  const page = Math.min(requestedPage,100000);
  const result = await filteredBookings(supabase,tenant.id,filters,tenant.timezone ?? "Asia/Manila",page);
  if (!result.ok) {
    if(page>1 && result.error.detail.databaseCode==="PGRST103") redirect(pageHref(1));
    return <ClientPageFailure error={result.error} tenantId={tenant.id} module="booking_page" />;
  }
  const {rows:listed,total}=result.data;
  const pages=Math.max(1,Math.ceil(total/BOOKING_PAGE_SIZE));
  if(page>pages)redirect(pageHref(pages));
  const canWrite = can(role, "settings.write");
  const settings = bookingSettingsFrom(tenant);
  // The notice line and its button name the same screen.
  const hoursScreen =
    tenant.status === "onboarding" || tenant.status === "ready_for_review" ? "onboarding" : "settings";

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
            <BookingSettingsPanel
              canWrite={canWrite}
              values={settings}
              businessAddress={tenant.business_address}
            />
        }
      />

      {tenant.business_hours === null ? (
        <div className="mb-6">
          <Notice
            title="Set your opening hours first"
            action={
              <Button
                size="sm"
                variant="secondary"
                href={`/${hoursScreen}`}
              >
                {`Open ${hoursScreen}`}
              </Button>
            }
          >
            Your booking page cannot offer times until your opening hours are set. Add them in{" "}
            {hoursScreen} before you take bookings.
          </Notice>
        </div>
      ) : null}

      <BookingAppointments
        filters={filters}
        appointments={listed}
        timeZone={tenant.timezone ?? undefined}
        total={total}
        page={page}
        pages={pages}
        pageSize={BOOKING_PAGE_SIZE}
        pageHref={pageHref}
      />
    </>
  );
}
