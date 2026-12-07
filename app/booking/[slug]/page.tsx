import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BookingForm } from "@/components/booking/BookingForm";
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
  if (!tenant.ok || !tenant.data) notFound();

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
        <div className="mx-auto w-full max-w-md space-y-2 rounded-card border border-hairline bg-raised px-5 py-6 text-center">
          <h1 className="text-xl font-semibold text-ink">{tenant.data.business_name}</h1>
          <p className="text-sm text-muted">
            This business is not taking bookings online right now.
          </p>
          {tenant.data.business_phone ? (
            <p className="text-sm text-ink">Call {tenant.data.business_phone} to book.</p>
          ) : null}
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
