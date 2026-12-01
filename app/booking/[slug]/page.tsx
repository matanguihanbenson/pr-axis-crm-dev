import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BookingForm } from "@/components/booking/BookingForm";
import { isSignedInAdmin } from "@/lib/auth/session";
import { bookingSettingsFrom, buildBookingDays, dateInZone } from "@/lib/booking";
import { getPublicBookingTenant, listActiveBookings } from "@/lib/db/booking";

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
  const from = new Date(Date.now() - 2 * 24 * 60 * 60_000);
  const to = new Date(Date.now() + 17 * 24 * 60 * 60_000);

  const counts = await listActiveBookings(
    tenant.data.id,
    from.toISOString(),
    to.toISOString(),
    dateInZone(from, timeZone),
    dateInZone(to, timeZone),
  );
  const days = buildBookingDays(
    tenant.data.business_hours,
    timeZone,
    counts.ok ? counts.data : { starts: [], dates: [] },
    settings,
  );

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-6 px-4 py-10">
      {testMode ? (
        <p
          role="status"
          className="rounded-card border border-warn/30 bg-warn/5 px-4 py-3 text-sm text-ink"
        >
          Test mode. This booking will not create a real appointment.
        </p>
      ) : null}

      <header className="flex items-center gap-3">
        {tenant.data.logo_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={tenant.data.logo_url}
            alt=""
            width={48}
            height={48}
            className="h-12 w-12 rounded-control object-contain"
          />
        ) : null}
        <div className="min-w-0">
          <h1 className="truncate text-xl font-semibold text-ink">
            {tenant.data.business_name}
          </h1>
          <p className="text-sm text-muted">Book an appointment</p>
        </div>
      </header>

      <section className="rounded-card border border-hairline bg-bg px-5 py-6">
        <BookingForm
          slug={tenant.data.slug}
          days={days}
          testMode={testMode}
          businessName={tenant.data.business_name}
        />
      </section>
    </main>
  );
}
