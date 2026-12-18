import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CalendarOff } from "lucide-react";
import { BookingForm } from "@/components/booking/BookingForm";
import { EmptyState } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/Button";
import { isSignedInAdmin } from "@/lib/auth/session";
import {
  bookingDateLabel,
  bookingHoursSummary,
  bookingSlotSettingsFrom,
  buildBookingDays,
  dateInZone,
  upcomingBookingDaysOff,
} from "@/lib/booking";
import {
  BOOKING_LINK_INACTIVE,
  BOOKING_NO_HOURS,
  BOOKING_SERVICES_EMPTY,
} from "@/lib/booking-link";
import { listBookingCounts, listPublicBookingServices, resolvePublicBookingLink } from "@/lib/db/booking";
import { priceWords } from "@/lib/services-words";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const resolved = await resolvePublicBookingLink(slug);
  const name =
    resolved.ok && resolved.data.state === "ok" ? resolved.data.tenant.business_name : null;
  return { title: { absolute: name ? `Book with ${name}` : "Book an appointment" } };
}

export default async function PublicBookingPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ test?: string }>;
}) {
  const { slug } = await params;
  const { test } = await searchParams;

  const resolved = await resolvePublicBookingLink(slug);
  if (!resolved.ok) notFound();

  if (resolved.data.state === "inactive") {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-5xl items-center px-4 py-10">
        <div className="mx-auto w-full max-w-md rounded-card border border-hairline bg-raised px-5 py-6">
          <p role="status" className="text-center text-base text-ink">
            {BOOKING_LINK_INACTIVE}
          </p>
        </div>
      </main>
    );
  }

  // A tenant that is closed or switched off gets no form and no reason.
  if (resolved.data.state !== "ok") {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-5xl items-center px-4 py-10">
        <div className="mx-auto w-full max-w-md rounded-card border border-hairline bg-raised px-5 py-6">
          <EmptyState
            headingLevel={2}
            icon={CalendarOff}
            title="Booking is not available for this account."
          />
        </div>
      </main>
    );
  }
  const tenant = resolved.data.tenant;

  // Test mode is for the admin's own test of the page. Without an admin
  // session the flag is ignored and the booking is a real one.
  const testMode = test === "1" && (await isSignedInAdmin());
  const timeZone = tenant.timezone || "UTC";
  const settings = bookingSlotSettingsFrom(tenant);
  const now = new Date();
  const today = dateInZone(now, timeZone);
  const month = today.slice(0, 7);

  const services = await listPublicBookingServices(tenant.id);
  const bookableServices = (services.ok ? services.data : []).map((service) => ({
    id: service.id,
    name: service.name,
    priceLabel: service.priceCents > 0 ? priceWords(service.priceCents, tenant.currency_code) : null,
  }));
  if (bookableServices.length === 0) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-5xl items-center px-4 py-10">
        <div className="mx-auto w-full max-w-md rounded-card border border-hairline bg-raised px-5 py-6">
          <div className="flex items-center gap-3">
            {tenant.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={tenant.logo_url}
                alt=""
                width={48}
                height={48}
                className="h-12 w-12 rounded-control object-contain"
              />
            ) : null}
            <h1 className="min-w-0 text-xl font-semibold break-words text-ink">
              {tenant.business_name}
            </h1>
          </div>
          <p className="mt-4 text-center text-sm text-muted">{BOOKING_SERVICES_EMPTY}</p>
        </div>
      </main>
    );
  }

  // Without a way to meet there is nothing to book, so the page is the
  // fallback the spec asks for rather than a form that cannot be submitted.
  if (settings.meetingMethods.length === 0) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-5xl items-center px-4 py-10">
        <div className="mx-auto w-full max-w-md rounded-card border border-hairline bg-raised px-5 py-6">
          <h1 className="text-center text-xl font-semibold text-ink">
            {tenant.business_name}
          </h1>
          {/* The same empty state as every other screen, so a closed page reads
              like the rest of the app instead of a one-off box. */}
          <div className="mt-4">
            <EmptyState
              headingLevel={2}
              icon={CalendarOff}
              title="Not taking bookings online"
              description={
                tenant.business_phone
                  ? `This business is not taking bookings online right now. Call ${tenant.business_phone} to book.`
                  : "This business is not taking bookings online right now."
              }
            />
          </div>
        </div>
      </main>
    );
  }

  // No availability rule and no opening hours means no day can ever be offered,
  // so the page says what is missing instead of painting an empty month grid.
  if (settings.availability === null && tenant.business_hours === null) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-5xl items-center px-3 py-8 sm:px-4 sm:py-10">
        <div className="mx-auto w-full max-w-md rounded-card border border-hairline bg-raised px-4 py-6 sm:px-5">
          <h1 className="text-center text-xl font-semibold break-words text-ink">
            {tenant.business_name}
          </h1>
          <div className="mt-4">
            <EmptyState
              headingLevel={2}
              icon={CalendarOff}
              title="Opening hours are not set"
              description={BOOKING_NO_HOURS}
              action={
                <Button href="/settings" variant="secondary" size="sm">
                  Set your opening hours so people can book
                </Button>
              }
            />
          </div>
        </div>
      </main>
    );
  }

  const counts = await listBookingCounts(tenant.id, timeZone, month);
  const days = buildBookingDays(
    tenant.business_hours,
    timeZone,
    counts.ok ? counts.data : { starts: [], dates: [] },
    settings,
    now,
    month,
  );
  const hoursSummary = bookingHoursSummary(tenant.business_hours, settings.availability);
  const upcomingDaysOff = upcomingBookingDaysOff(settings.daysOff, today).map((entry) => ({
    ...entry,
    label: bookingDateLabel(entry.date),
  }));

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col gap-6 px-4 py-10">
      {testMode ? (
        <p
          role="status"
          className="rounded-card border border-warn/30 bg-warn/5 px-4 py-3 text-sm text-ink"
        >
          Test mode. This booking will appear on the Calendar with a Test badge. No workflow runs and
          nothing is sent.
        </p>
      ) : null}

      <BookingForm
        slug={slug}
        businessName={tenant.business_name}
        businessPhone={tenant.business_phone}
        logoUrl={tenant.logo_url}
        services={bookableServices}
        slotMinutes={settings.slotMinutes}
        businessTimeZone={timeZone}
        today={today}
        initialMonth={month}
        initialDays={days}
        testMode={testMode}
        queueApplies={settings.maxPerHour !== null && settings.maxPerHour > 1}
        meetingMethods={settings.meetingMethods}
        intro={settings.intro}
        hoursSummary={hoursSummary}
        upcomingDaysOff={upcomingDaysOff}
      />
    </main>
  );
}
