"use client";

import { useState, useTransition } from "react";
import { createBookingAction } from "@/app/booking/[slug]/actions";
import { Button } from "@/components/ui/Button";
import type { BookingDay } from "@/lib/booking";

export function BookingForm({
  slug,
  days,
  testMode,
  businessName,
}: {
  slug: string;
  days: BookingDay[];
  testMode: boolean;
  businessName: string;
}) {
  const [date, setDate] = useState(days[0]?.date ?? null);
  const [start, setStart] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const day = days.find((entry) => entry.date === date) ?? null;

  function submit(formData: FormData) {
    if (!day || !start) {
      setError("Choose a date and a time.");
      return;
    }

    setError(null);
    startTransition(async () => {
      const result = await createBookingAction({
        slug,
        date: day.date,
        start,
        name: String(formData.get("name") ?? ""),
        phone: String(formData.get("phone") ?? ""),
        email: String(formData.get("email") ?? ""),
        isTest: testMode,
        website: String(formData.get("website") ?? ""),
      });

      if (result.error) {
        setError(result.error);
        return;
      }
      setConfirmed(result.when);
    });
  }

  if (confirmed) {
    return (
      <div className="space-y-2 rounded-card border border-hairline bg-raised px-5 py-6">
        <h2 className="text-lg font-semibold text-ink">
          {testMode ? "Test booking saved" : "You are booked"}
        </h2>
        <p className="text-sm text-muted">
          {testMode
            ? `${businessName} will see this on the Calendar with a Test badge. No workflow runs and nothing is sent.`
            : `${businessName} will see you on ${confirmed}.`}
        </p>
      </div>
    );
  }

  if (!days.length) {
    return (
      <div className="rounded-card border border-hairline bg-raised px-5 py-6">
        <p className="text-sm text-ink">No times are available in the next two weeks.</p>
        <p className="mt-1 text-sm text-muted">Call {businessName} to book.</p>
      </div>
    );
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        submit(new FormData(event.currentTarget));
      }}
      className="space-y-5"
    >
      <fieldset className="space-y-2">
        <legend className="text-xs font-medium text-muted">Pick a day</legend>
        <div className="flex gap-2 overflow-x-auto pb-1">
          {days.map((entry) => (
            <button
              key={entry.date}
              type="button"
              aria-pressed={entry.date === date}
              onClick={() => {
                setDate(entry.date);
                setStart(null);
              }}
              className={`shrink-0 rounded-control border px-3 py-2 text-center ${
                entry.date === date
                  ? "border-accent bg-raised text-ink"
                  : "border-hairline text-muted"
              }`}
            >
              <span className="block text-[11px] uppercase">{entry.weekday}</span>
              <span className="block text-sm">{entry.label}</span>
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-xs font-medium text-muted">Pick a time</legend>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {day?.slots.map((slot) => (
            <button
              key={slot.start}
              type="button"
              aria-pressed={slot.start === start}
              onClick={() => setStart(slot.start)}
              className={`rounded-control border px-2 py-2 text-sm ${
                slot.start === start
                  ? "border-accent bg-raised text-ink"
                  : "border-hairline text-muted"
              }`}
            >
              {slot.label}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="space-y-3">
        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted">Name</span>
          <input
            name="name"
            required
            maxLength={120}
            autoComplete="name"
            className="w-full rounded-control border border-hairline bg-raised px-3 py-2 text-sm text-ink outline-none focus-visible:border-accent"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted">Phone</span>
          <input
            name="phone"
            required
            type="tel"
            autoComplete="tel"
            placeholder="+1 555 010 2030"
            className="w-full rounded-control border border-hairline bg-raised px-3 py-2 text-sm text-ink outline-none focus-visible:border-accent"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted">Email</span>
          <input
            name="email"
            required
            type="email"
            autoComplete="email"
            className="w-full rounded-control border border-hairline bg-raised px-3 py-2 text-sm text-ink outline-none focus-visible:border-accent"
          />
        </label>
        <input
          name="website"
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          className="hidden"
        />
      </div>

      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}

      <Button type="submit" variant="primary" disabled={pending} className="w-full">
        {pending ? "Booking" : "Book appointment"}
      </Button>
    </form>
  );
}
