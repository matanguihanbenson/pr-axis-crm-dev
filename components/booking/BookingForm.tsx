"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { ArrowLeft, CheckCircle2, X } from "lucide-react";
import {
  createBookingAction,
  enterQueueAction,
  leaveQueueAction,
  queueStatusAction,
} from "@/app/booking/[slug]/actions";
import { Button } from "@/components/ui/Button";
import {
  fullDayMessage,
  fullHourMessage,
  ordinal,
  type BookingDay,
  type BookingHour,
  type BookingSlot,
} from "@/lib/booking";
import type { BookingQueueState } from "@/lib/db/booking-queue";

type QueueSlot = { date: string; start: string };

function tokenFromBrowser(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}-visitor`;
}

const QUEUE_POLL_MS = 4000;

function spotsLabel(count: number): string {
  return `${count} spot${count === 1 ? "" : "s"} left`;
}

function slotHourLabel(days: BookingDay[], date: string, start: string): string | null {
  return (
    days
      .find((entry) => entry.date === date)
      ?.hours.find((entry) => entry.slots.some((slot) => slot.start === start))?.label ?? null
  );
}

function choiceClass(selected: boolean, disabled = false): string {
  if (selected) return "border-accent bg-raised text-ink";
  if (disabled) return "border-hairline text-muted opacity-60";
  return "border-hairline text-muted";
}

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
  const [date, setDate] = useState<string | null>(null);
  const [view, setView] = useState<"calendar" | "times">("calendar");
  const [detailOpen, setDetailOpen] = useState(false);
  const [start, setStart] = useState<string | null>(null);
  const [noTime, setNoTime] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [queue, setQueue] = useState<BookingQueueState | null>(null);
  const [queueBusy, setQueueBusy] = useState(false);
  const [confirmed, setConfirmed] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const token = useRef(tokenFromBrowser());
  const queuedSlot = useRef<QueueSlot | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const day = days.find((entry) => entry.date === date) ?? null;
  const availableStarts = new Set(day?.slots.map((slot) => slot.start) ?? []);
  const waiting = queue?.status === "waiting";

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (detailOpen && !dialog.open) dialog.showModal();
    if (!detailOpen && dialog.open) dialog.close();
  }, [detailOpen]);

  async function leaveQueue() {
    const held = queuedSlot.current;
    queuedSlot.current = null;
    setQueue(null);
    if (held) {
      await leaveQueueAction({ slug, date: held.date, start: held.start, token: token.current });
    }
  }

  function closeDetail() {
    if (!detailOpen) return;
    void leaveQueue();
    setDetailOpen(false);
    setStart(null);
    setNoTime(false);
    setError(null);
    setView(day?.hourRequired ? "times" : "calendar");
  }

  function chooseDay(entry: BookingDay) {
    setError(null);
    setNotice(null);
    if (entry.full) {
      setNotice(fullDayMessage(entry.longLabel));
      return;
    }
    setDate(entry.date);
    setStart(null);
    setNoTime(false);
    if (entry.hourRequired) {
      setView("times");
      return;
    }
    setView("calendar");
    setDetailOpen(true);
  }

  async function chooseTime(slot: BookingSlot, hour: BookingHour) {
    if (!day) return;
    if (day.full || hour.full || !availableStarts.has(slot.start)) {
      setNotice(
        hour.full
          ? fullHourMessage(hour.label)
          : "That time is no longer available. Choose another time.",
      );
      setError(null);
      return;
    }

    await leaveQueue();
    setStart(slot.start);
    setNoTime(false);
    setError(null);
    setNotice(null);

    if (!day.hourRequired) {
      setDetailOpen(true);
      return;
    }

    setQueueBusy(true);
    const result = await enterQueueAction({
      slug,
      date: day.date,
      start: slot.start,
      token: token.current,
    });
    setQueueBusy(false);
    if (result.error) {
      setStart(null);
      setError(result.error);
      return;
    }
    if (!result.state || result.state.status === "full") {
      setStart(null);
      setNotice(fullHourMessage(hour.label));
      return;
    }
    queuedSlot.current = { date: day.date, start: slot.start };
    setQueue(result.state);
    setDetailOpen(true);
  }

  function chooseNoTime() {
    void leaveQueue();
    setStart(null);
    setNoTime(true);
    setError(null);
    setNotice(null);
  }

  const selectedHour =
    day && start
      ? (day.hours.find((entry) => entry.slots.some((slot) => slot.start === start)) ?? null)
      : null;
  const selectedHourLabel = selectedHour?.label ?? null;
  const selectedSlot =
    selectedHour?.slots.find((slot) => slot.start === start)?.label ?? null;
  const timeLabel = selectedSlot ?? (noTime ? "No time" : null);

  useEffect(() => {
    if (!start || !queuedSlot.current) return;
    const status = queue?.status;
    if (status !== "waiting" && status !== "inside") return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function poll() {
      const held = queuedSlot.current;
      if (cancelled || !held) return;

      const result = await queueStatusAction({
        slug,
        date: held.date,
        start: held.start,
        token: token.current,
      });
      if (cancelled) return;

      const next = result.state;
      if (!result.error && next) {
        const label = slotHourLabel(days, held.date, held.start);

        if (status === "waiting" && next.status === "inside" && label) {
          setNotice(`Your turn. You can book ${label} now. You have 5 minutes.`);
        }

        if (next.status === "gone" || next.status === "full") {
          queuedSlot.current = null;
          setStart(null);
          setQueue(null);
          setDetailOpen(false);
          setView("times");
          setNotice(
            next.status === "full"
              ? label
                ? fullHourMessage(label)
                : "That time is no longer available. Choose another time."
              : label
                ? `Your 5 minutes for ${label} ran out. Join the queue again to try again.`
                : null,
          );
          return;
        }

        if (next.status === "none") {
          queuedSlot.current = null;
          setQueue(null);
          setDetailOpen(false);
          setView("times");
          return;
        }

        setQueue(next);
      }

      timer = setTimeout(poll, QUEUE_POLL_MS);
    }

    timer = setTimeout(poll, QUEUE_POLL_MS);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [slug, days, queue?.status, start]);

  useEffect(() => {
    function leave() {
      const held = queuedSlot.current;
      if (!held) return;
      const body = JSON.stringify({
        slug,
        date: held.date,
        start: held.start,
        token: token.current,
      });
      navigator.sendBeacon(
        "/api/booking/queue",
        new Blob([body], { type: "application/json" }),
      );
    }
    window.addEventListener("pagehide", leave);
    return () => window.removeEventListener("pagehide", leave);
  }, [slug]);

  function submit(formData: FormData) {
    if (!day) {
      setError("Choose a date.");
      return;
    }
    if (day.hourRequired && !start) {
      setError("Choose a time.");
      return;
    }

    setError(null);
    startTransition(async () => {
      const result = await createBookingAction({
        slug,
        date: day.date,
        start: start ?? null,
        name: String(formData.get("name") ?? ""),
        phone: String(formData.get("phone") ?? ""),
        email: String(formData.get("email") ?? ""),
        isTest: testMode,
        token: token.current,
        website: String(formData.get("website") ?? ""),
      });

      if (result.error) {
        setError(result.error);
        return;
      }
      queuedSlot.current = null;
      setQueue(null);
      setDetailOpen(false);
      setConfirmed(result.when);
    });
  }

  if (confirmed) {
    return (
      <div className="space-y-2 rounded-card border border-hairline bg-raised px-5 py-6">
        <CheckCircle2 className="size-5 text-ok" aria-hidden />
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
    <div className="space-y-5">
      {view === "calendar" ? (
        <fieldset className="space-y-3">
          <legend className="text-xs font-medium text-muted">Pick a date</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
            {days.map((entry) => (
              <button
                key={entry.date}
                type="button"
                aria-pressed={entry.date === date}
                aria-disabled={entry.full}
                onClick={() => chooseDay(entry)}
                className={`rounded-control border px-3 py-3 text-center ${choiceClass(
                  entry.date === date,
                  entry.full,
                )}`}
              >
                <span className="block text-[11px] uppercase">{entry.weekday}</span>
                <span className="block text-sm">{entry.label}</span>
                {entry.remaining !== null ? (
                  <span className="block text-[11px]">
                    {entry.full ? "Full" : spotsLabel(entry.remaining)}
                  </span>
                ) : null}
              </button>
            ))}
          </div>
        </fieldset>
      ) : null}

      {view === "times" && day ? (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setView("calendar")}
              icon={<ArrowLeft className="size-4" aria-hidden />}
            >
              Back
            </Button>
            <p className="text-sm font-medium text-ink">{day.longLabel}</p>
          </div>
          <fieldset className="space-y-3">
            <legend className="text-xs font-medium text-muted">Pick a time</legend>
            {day.hours.map((hour) => (
              <div key={hour.hour} className="space-y-1">
                <p className="text-[11px] text-muted">
                  {hour.label}
                  {hour.remaining !== null ? `, ${spotsLabel(hour.remaining)}` : ""}
                  {hour.full ? " Full" : ""}
                </p>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {hour.slots.map((slot) => {
                    const disabled = hour.full || day.full || !availableStarts.has(slot.start);
                    return (
                      <button
                        key={slot.start}
                        type="button"
                        aria-pressed={slot.start === start}
                        aria-disabled={disabled}
                        disabled={queueBusy}
                        onClick={() => chooseTime(slot, hour)}
                        className={`rounded-control border px-2 py-3 text-sm ${choiceClass(
                          slot.start === start,
                          disabled,
                        )}`}
                      >
                        {slot.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </fieldset>
        </div>
      ) : null}

      {!detailOpen && error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}

      {!detailOpen && notice ? (
        <p
          role="status"
          className="rounded-control border border-hairline bg-raised px-3 py-2 text-sm text-ink"
        >
          {notice}
        </p>
      ) : null}

      <dialog
        ref={dialogRef}
        aria-labelledby="booking-detail-title"
        onClose={closeDetail}
        className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none border-0 bg-bg p-0 text-ink backdrop:bg-ink/40 sm:ml-auto sm:max-w-xl"
      >
        <div className="flex h-dvh flex-col">
          <div className="flex items-center justify-between border-b border-hairline px-5 py-4">
            <h2 id="booking-detail-title" className="text-base font-semibold text-ink">
              Book an appointment
            </h2>
            <button
              type="button"
              aria-label="Close"
              onClick={() => dialogRef.current?.close()}
              className="rounded-control p-1 text-muted hover:text-ink"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-5 py-4">
            {waiting && queue ? (
              <div className="space-y-3 rounded-card border border-hairline bg-raised px-4 py-4">
                {day ? <p className="text-sm font-medium text-ink">{day.longLabel}</p> : null}
                <p role="status" className="text-sm text-ink">
                  {queue.inside} {queue.inside === 1 ? "person is" : "people are"} booking{" "}
                  {selectedHourLabel} right now. You are {ordinal(queue.position)} in line. We will
                  let you in as soon as a spot opens.
                </p>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => dialogRef.current?.close()}
                >
                  Leave the queue
                </Button>
              </div>
            ) : day ? (
              <div className="space-y-4">
                <dl className="grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <dt className="text-[11px] uppercase tracking-wide text-muted">Date</dt>
                    <dd className="mt-0.5 font-medium text-ink">{day.longLabel}</dd>
                  </div>
                  {timeLabel ? (
                    <div>
                      <dt className="text-[11px] uppercase tracking-wide text-muted">Time</dt>
                      <dd className="mt-0.5 font-medium text-ink">{timeLabel}</dd>
                    </div>
                  ) : null}
                </dl>

                {day.remaining !== null || selectedHour?.remaining != null ? (
                  <p className="text-xs text-muted">
                    {day.remaining !== null ? spotsLabel(day.remaining) : null}
                    {day.remaining !== null && selectedHour?.remaining != null ? " · " : null}
                    {selectedHour?.remaining != null
                      ? `${selectedHour.label}: ${spotsLabel(selectedHour.remaining)}`
                      : null}
                  </p>
                ) : null}

                {!day.hourRequired ? (
                  <fieldset className="space-y-2">
                    <legend className="text-xs font-medium text-muted">
                      Pick a time (optional)
                    </legend>
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        aria-pressed={noTime}
                        onClick={chooseNoTime}
                        className={`rounded-control border px-2 py-2 text-sm ${choiceClass(noTime)}`}
                      >
                        No time
                      </button>
                      {day.slots.map((slot) => (
                        <button
                          key={slot.start}
                          type="button"
                          aria-pressed={slot.start === start}
                          onClick={() => {
                            setStart(slot.start);
                            setNoTime(false);
                            setError(null);
                          }}
                          className={`rounded-control border px-2 py-2 text-sm ${choiceClass(
                            slot.start === start,
                          )}`}
                        >
                          {slot.label}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                ) : null}

                {notice ? (
                  <p
                    role="status"
                    className="rounded-control border border-hairline bg-raised px-3 py-2 text-sm text-ink"
                  >
                    {notice}
                  </p>
                ) : null}

                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    submit(new FormData(event.currentTarget));
                  }}
                  className="space-y-3"
                >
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

                  {error ? (
                    <p role="alert" className="text-sm text-danger">
                      {error}
                    </p>
                  ) : null}

                  <Button
                    type="submit"
                    variant="primary"
                    disabled={pending || queueBusy}
                    className="w-full"
                  >
                    {pending ? "Booking" : "Book appointment"}
                  </Button>
                </form>
              </div>
            ) : null}
          </div>
        </div>
      </dialog>
    </div>
  );
}
