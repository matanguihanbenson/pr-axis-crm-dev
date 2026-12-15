import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CalendarOff } from "lucide-react";
import { BookingForm } from "@/components/booking/BookingForm";
import { EmptyState } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/Button";
import { isSignedInAdmin } from "@/lib/auth/session";
import { bookingSettingsFrom, buildBookingDays, dateInZone } from "@/lib/booking";
import { getPublicBookingTenant, listBookingCounts } from "@/lib/db/booking";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const tenant = await getPublicBookingTenant(slug);
  const name = tenant.ok ? tenant.data?.business_name : null;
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

  const tenant = await getPublicBookingTenant(slug);
  if (!tenant.ok) notFound();

  // A tenant that exists but is not active gets no form, no services and no
  // calendar, and no reason is given.
  if (!tenant.data) {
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

  // Test mode is for the admin's own test of the page. Without an admin
  // session the flag is ignored and the booking is a real one.
  const testMode = test === "1" && (await isSignedInAdmin());
  const timeZone = tenant.data.timezone || "UTC";
  const settings = bookingSettingsFrom(tenant.data);
  const now = new Date();
  const today = dateInZone(now, timeZone);
  const month = today.slice(0, 7);

  // Without a way to meet there is nothing to book, so the page is the
  // fallback the spec asks for rather than a form that cannot be submitted.
  if (settings.meetingMethods.length === 0) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-5xl items-center px-4 py-10">
        <div className="mx-auto w-full max-w-md rounded-card border border-hairline bg-raised px-5 py-6">
          <h1 className="text-center text-xl font-semibold text-ink">
            {tenant.data.business_name}
          </h1>
          {/* The same empty state as every other screen, so a closed page reads
              like the rest of the app instead of a one-off box. */}
          <div className="mt-4">
            <EmptyState
              headingLevel={2}
              icon={CalendarOff}
              title="Not taking bookings online"
              description={
                tenant.data.business_phone
                  ? `This business is not taking bookings online right now. Call ${tenant.data.business_phone} to book.`
                  : "This business is not taking bookings online right now."
              }
            />
          </div>
        </div>
      </main>
    );
  }

  // No opening hours means no day can ever be offered, so the page says what is
  // missing instead of painting a month grid with nothing in it.
  if (tenant.data.business_hours === null) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-5xl items-center px-3 py-8 sm:px-4 sm:py-10">
        <div className="mx-auto w-full max-w-md rounded-card border border-hairline bg-raised px-4 py-6 sm:px-5">
          <h1 className="text-center text-xl font-semibold break-words text-ink">
            {tenant.data.business_name}
          </h1>
          <div className="mt-4">
            <EmptyState
              headingLevel={2}
              icon={CalendarOff}
              title="Opening hours are not set"
              description="This business has not set its opening hours yet, so there is no time to book. The owner can set them in Settings."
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

  const counts = await listBookingCounts(tenant.data.id, timeZone, month);
  const days = buildBookingDays(
    tenant.data.business_hours,
    timeZone,
    counts.ok ? counts.data : { starts: [], dates: [] },
    settings,
    now,
    month,
  );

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
        slug={tenant.data.slug}
        businessName={tenant.data.business_name}
        businessPhone={tenant.data.business_phone}
        logoUrl={tenant.data.logo_url}
        slotMinutes={settings.slotMinutes}
        businessTimeZone={timeZone}
        today={today}
        initialMonth={month}
        initialDays={days}
        testMode={testMode}
        queueApplies={settings.maxPerHour !== null && settings.maxPerHour > 1}
        meetingMethods={settings.meetingMethods}
        intro={settings.intro}
      />
    </main>
  );
}
