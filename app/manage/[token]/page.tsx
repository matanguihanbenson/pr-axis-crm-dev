import type { Metadata } from "next";
import { CalendarOff, CheckCircle2 } from "lucide-react";
import { manageLength, manageMoment, manageWhen } from "@/lib/appointment-manage";
import { bookingSlotSettingsFrom, buildBookingDays, dateInZone } from "@/lib/booking";
import { readManagedBooking } from "@/lib/db/appointment-manage";
import { getPublicBookingTenant, listBookingCounts } from "@/lib/db/booking";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { cancelBookingAction, moveBookingAction } from "./actions";

export const metadata: Metadata = { title: "Your booking" };

const NOT_FOUND =
  "We could not find that booking. Check the link in your booking message, or call the business.";

const DONE: Record<string, { tone: "ok" | "warn"; text: string }> = {
  cancelled: { tone: "ok", text: "Your booking is cancelled. The time is free for someone else now." },
  moved: { tone: "ok", text: "Your booking is moved. The business has the new time." },
  taken: { tone: "warn", text: "That time was taken while you were choosing. Please choose another time." },
  late: { tone: "warn", text: "That time cannot be booked now. Please choose another time." },
  closed: {
    tone: "warn",
    text: "This booking can no longer be changed here. Please call the business.",
  },
  busy: { tone: "warn", text: "Too many tries just now. Wait a minute and try again." },
  failed: { tone: "warn", text: "The change did not go through. Please try again, or call the business." },
  unknown: { tone: "warn", text: NOT_FOUND },
};

function Panel({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl items-start justify-center px-4 py-10">
      <div className="w-full rounded-card border border-hairline bg-raised px-5 py-6">{children}</div>
    </main>
  );
}

export default async function ManageBookingPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ done?: string }>;
}) {
  const { token } = await params;
  const { done } = await searchParams;
  const notice = done ? DONE[done] : undefined;

  const admin = getAdminSupabase();
  const booking = admin ? await readManagedBooking(admin, token) : null;

  if (!booking || !booking.ok || !booking.data) {
    return (
      <Panel>
        <h1 className="text-xl font-semibold text-ink">Your booking</h1>
        <p className="mt-3 text-sm text-ink">{NOT_FOUND}</p>
      </Panel>
    );
  }

  const found = booking.data;
  const when = manageWhen(found.startsAt, found.timeZone);
  const phone = found.businessPhone?.trim() ?? "";
  const callLine = phone
    ? `Call ${phone} to change this booking.`
    : "Call the business to change this booking.";

  const details = (
    <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
      <div>
        <dt className="text-[0.6875rem] uppercase tracking-wide text-muted">When</dt>
        <dd className="mt-0.5 font-medium break-words text-ink">{when}</dd>
      </div>
      <div>
        <dt className="text-[0.6875rem] uppercase tracking-wide text-muted">Length</dt>
        <dd className="mt-0.5 font-medium text-ink">
          {manageLength(
            Math.round(
              (new Date(found.endsAt).getTime() - new Date(found.startsAt).getTime()) / 60_000,
            ),
          )}
        </dd>
      </div>
      {found.meeting ? (
        <div>
          <dt className="text-[0.6875rem] uppercase tracking-wide text-muted">How you meet</dt>
          <dd className="mt-0.5 font-medium text-ink">{found.meeting.label}</dd>
          {found.meeting.details ? (
            <dd className="mt-0.5 text-xs break-words text-muted">{found.meeting.details}</dd>
          ) : null}
        </div>
      ) : null}
    </dl>
  );

  const noticeLine = notice ? (
    <p
      role="status"
      className={
        notice.tone === "ok"
          ? "mt-4 rounded-control border border-ok/30 bg-ok/5 px-3 py-2 text-sm text-ink"
          : "mt-4 rounded-control border border-warn/30 bg-warn/5 px-3 py-2 text-sm text-ink"
      }
    >
      {notice.text}
    </p>
  ) : null;

  if (found.state === "cancelled") {
    return (
      <Panel>
        <h1 className="text-xl font-semibold break-words text-ink">{found.businessName}</h1>
        <p className="mt-3 text-sm text-ink">
          This booking was cancelled on {manageMoment(found.updatedAt, found.timeZone)}.
        </p>
        <p className="mt-2 text-sm text-muted">The booking was for {when}.</p>
        {phone ? <p className="mt-4 text-sm text-ink">{callLine}</p> : null}
      </Panel>
    );
  }

  // A paused, offboarded or switched-off business gets the phone and no list:
  // the customer must not pick a time the business will not take.
  const tenant = await getPublicBookingTenant(found.slug);
  if (!tenant.ok || !tenant.data) {
    return (
      <Panel>
        <h1 className="text-xl font-semibold break-words text-ink">{found.businessName}</h1>
        {details}
        <p className="mt-4 text-sm text-ink">
          This booking cannot be changed online right now. {callLine}
        </p>
      </Panel>
    );
  }

  if (found.state === "past" || found.state === "closed") {
    return (
      <Panel>
        <h1 className="text-xl font-semibold break-words text-ink">{found.businessName}</h1>
        {details}
        <p className="mt-4 text-sm text-ink">
          {found.state === "past"
            ? "This booking has already started, so it can no longer be changed here."
            : `It is too close to the start time to change this booking here. It can be changed until ${found.cutoffHours} hours before it starts.`}{" "}
          {callLine}
        </p>
      </Panel>
    );
  }

  const settings = bookingSlotSettingsFrom(tenant.data);
  const month = dateInZone(new Date(found.startsAt), found.timeZone).slice(0, 7);
  const counts = await listBookingCounts(found.tenantId, found.timeZone, month);
  const days = counts.ok
    ? buildBookingDays(
        tenant.data.business_hours,
        found.timeZone,
        counts.data,
        settings,
        new Date(),
        month,
      )
    : [];

  return (
    <Panel>
      <div className="flex items-start gap-2">
        <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-ok" aria-hidden />
        <div>
          <h1 className="text-xl font-semibold break-words text-ink">{found.businessName}</h1>
          <p className="text-sm text-muted">Your booking</p>
        </div>
      </div>

      {noticeLine}
      {details}

      <form action={cancelBookingAction} className="mt-6">
        <input type="hidden" name="token" value={token} />
        <button
          type="submit"
          className="inline-flex min-h-11 items-center rounded-control border border-hairline bg-raised px-4 text-sm text-ink hover:bg-sunken"
        >
          Cancel this booking
        </button>
      </form>

      <h2 className="mt-8 text-base font-semibold text-ink">Move it to another time</h2>
      {days.length === 0 ? (
        <div className="mt-3 flex items-start gap-2 text-sm text-muted">
          <CalendarOff className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>There is no other time open this month. {callLine}</p>
        </div>
      ) : (
        <div className="mt-3 space-y-4">
          {days.slice(0, 14).map((day) => (
            <div key={day.date}>
              <p className="text-sm font-medium text-ink">{day.longLabel}</p>
              <div className="mt-1 flex flex-wrap gap-2">
                {day.slots.map((slot) => (
                  <form key={slot.start} action={moveBookingAction}>
                    <input type="hidden" name="token" value={token} />
                    <input type="hidden" name="start" value={slot.start} />
                    <button
                      type="submit"
                      className="inline-flex min-h-11 items-center rounded-control border border-hairline bg-raised px-3 text-sm text-ink hover:bg-sunken"
                    >
                      {slot.label}
                    </button>
                  </form>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}
