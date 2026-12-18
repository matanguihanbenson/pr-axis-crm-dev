"use client";

import { PhoneInput } from "@/components/ui/PhoneInput";
import { useEffect, useRef, useState, useTransition } from "react";
import { CalendarClock, CalendarOff, CheckCircle2, Clock3, Globe, Loader2, X } from "lucide-react";
import {
  createBookingAction,
  enterQueueAction,
  leaveQueueAction,
  monthDaysAction,
  queueStatusAction,
} from "@/app/booking/[slug]/actions";
import { BookingMonthCalendar } from "@/components/booking/BookingMonthCalendar";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { Select } from "@/components/ui/Input";
import {
  dateInZone,
  fullHourMessage,
  ordinal,
  type BookingDay,
  type BookingSlot,
  type MeetingMethod,
} from "@/lib/booking";
import type { BookingQueueState } from "@/lib/db/booking-queue";
import { BOOKING_CONFIRMATION, BOOKING_NO_HOURS } from "@/lib/booking-link";
import { timezoneOptions } from "@/lib/onboarding-fields";

type PublicServiceOption = { id: string; name: string; priceLabel: string | null };

type QueueSlot = { date: string; start: string };

function tokenFromBrowser(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}-visitor`;
}

const QUEUE_POLL_MS = 4000;

/** The app's tenant timezone list, plus UTC, which the browser list omits. */
const ZONE_OPTIONS = ["UTC", ...timezoneOptions()].filter(
  (zone, index, all) => all.indexOf(zone) === index,
);

function spotsLabel(count: number): string {
  return `${count} spot${count === 1 ? "" : "s"} left`;
}

function durationLabel(minutes: number): string {
  return `${minutes} minutes`;
}

/** The whole appointment in one line, in the visitor's own zone. */
function whenInZone(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(new Date(iso));
}

/** The visitor's clock for a slot instant. Availability itself never moves. */
function timeInZone(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(new Date(iso));
}

function dayInZone(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone,
  }).format(new Date(iso));
}

function slotHourLabel(days: BookingDay[], date: string, start: string): string | null {
  return (
    days
      .find((entry) => entry.date === date)
      ?.hours.find((entry) => entry.slots.some((slot) => slot.start === start))?.label ?? null
  );
}

function MethodDetails({ method }: { method: MeetingMethod }) {
  if (method.id === "phone") return <span>We'll call you at the number you give</span>;
  if (!method.details) return null;
  if (method.id === "google_meet" || method.id === "zoom") {
    return (
      <a
        href={method.details}
        target="_blank"
        rel="noreferrer"
        className="break-all text-accent hover:underline"
      >
        {method.details}
      </a>
    );
  }
  return <span>{method.details}</span>;
}

function choiceClass(selected: boolean, disabled = false): string {
  if (selected) return "border-accent bg-raised text-ink";
  if (disabled) return "border-hairline text-muted opacity-60";
  return "border-hairline text-ink hover:bg-raised";
}

export function BookingForm({
  slug,
  businessName,
  businessPhone,
  logoUrl,
  services,
  slotMinutes,
  businessTimeZone,
  today,
  initialMonth,
  initialDays,
  testMode,
  queueApplies,
  meetingMethods,
  intro,
  hoursSummary,
  upcomingDaysOff,
}: {
  slug: string;
  businessName: string;
  /** The number a visitor can call when a booking needs a change. */
  businessPhone: string | null;
  logoUrl: string | null;
  /** Active services only, with the service's own price when it has one. */
  services: PublicServiceOption[];
  slotMinutes: number;
  businessTimeZone: string;
  today: string;
  initialMonth: string;
  initialDays: BookingDay[];
  testMode: boolean;
  /** The same condition the server uses: only a clock-hour cap above one queues. */
  queueApplies: boolean;
  /** At least one method, in the order the business listed them. */
  meetingMethods: MeetingMethod[];
  /** The business's greeting, empty when it has not written one. */
  intro: string;
  /** The owner's available hours in plain words, or null when none are set. */
  hoursSummary: string | null;
  /** Future days off in the business timezone, with a readable date label. */
  upcomingDaysOff: Array<{ date: string; note: string; label: string }>;
}) {
  const [month, setMonth] = useState(initialMonth);
  const [days, setDays] = useState<BookingDay[]>(initialDays);
  const [monthLoading, setMonthLoading] = useState(false);
  const [monthError, setMonthError] = useState<string | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [start, setStart] = useState<string | null>(null);
  const [noTime, setNoTime] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [queue, setQueue] = useState<BookingQueueState | null>(null);
  const [queueEntering, setQueueEntering] = useState(false);
  const [confirmed, setConfirmed] = useState<{
    when: string;
    managePath?: string | null;
    start: string | null;
    meetingMethod: MeetingMethod | null;
    serviceName: string | null;
    ics: string | null;
  } | null>(null);
  const [visitorZone, setVisitorZone] = useState(businessTimeZone);
  // A business that offers one way to meet has already chosen it.
  const soloMeeting = meetingMethods.length === 1 ? (meetingMethods[0] ?? null) : null;
  const [meetingId, setMeetingId] = useState<string | null>(soloMeeting?.id ?? null);
  const [serviceId, setServiceId] = useState<string | null>(
    services.length === 1 ? (services[0]?.id ?? null) : null,
  );
  const [pending, startTransition] = useTransition();

  const token = useRef(tokenFromBrowser());
  const startedAt = useRef(new Date().toISOString());
  const queuedSlot = useRef<QueueSlot | null>(null);
  const entering = useRef(false);
  const submitting = useRef(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const day = days.find((entry) => entry.date === date) ?? null;
  const waiting = queue?.status === "waiting";
  const selectedSlot = day && start ? (day.slots.find((slot) => slot.start === start) ?? null) : null;
  const hourLabel = day && start ? slotHourLabel(days, day.date, start) : null;
  const slotLabel = selectedSlot ? timeInZone(selectedSlot.start, visitorZone) : null;
  const chosenMeeting = meetingMethods.find((method) => method.id === meetingId) ?? null;
  const chosenService = services.find((service) => service.id === serviceId) ?? null;
  const visitorDay =
    selectedSlot && dateInZone(new Date(selectedSlot.start), visitorZone) !== day?.date
      ? dayInZone(selectedSlot.start, visitorZone)
      : null;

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
    entering.current = false;
    setQueueEntering(false);
    setDetailOpen(false);
    setStart(null);
    setNoTime(false);
    setMeetingId(soloMeeting?.id ?? null);
    setError(null);
    setNotice(null);
  }

  async function changeMonth(next: string) {
    if (monthLoading || next === month) return;
    void leaveQueue();
    setMonth(next);
    setDays([]);
    setDate(null);
    setStart(null);
    setNoTime(false);
    setError(null);
    setNotice(null);
    setMonthError(null);
    setMonthLoading(true);
    const result = await monthDaysAction({ slug, month: next });
    setMonthLoading(false);
    if (result.error) {
      setMonthError(result.error);
      return;
    }
    setDays(result.days);
  }

  function chooseDay(next: string) {
    setDate(next);
    setStart(null);
    setNoTime(false);
    setError(null);
    setNotice(null);
  }

  function chooseTime(slot: BookingSlot) {
    if (!day) return;
    // A second click while the hold is being entered must not enter it twice.
    if (entering.current) return;

    const date = day.date;
    const hour = slotHourLabel(days, date, slot.start) ?? slot.label;
    // The selection and the drawer are shown at once; nothing in this path
    // waits for the server. Releasing an old hold happens behind the drawer.
    setStart(slot.start);
    setNoTime(false);
    setError(null);
    setNotice(null);
    setDetailOpen(true);

    // The queue cannot apply, so there is nothing to hold and no call to make.
    if (!queueApplies) return;

    entering.current = true;
    setQueueEntering(true);
    void (async () => {
      // Release any hold on another slot first, so the two writes cannot race.
      await leaveQueue();
      const result = await enterQueueAction({
        slug,
        date,
        start: slot.start,
        token: token.current,
      });
      entering.current = false;
      setQueueEntering(false);
      if (result.error) {
        setStart(null);
        setQueue(null);
        setError(result.error);
        return;
      }
      if (!result.state || result.state.status === "full") {
        setStart(null);
        setQueue(null);
        setNotice(fullHourMessage(hour));
        return;
      }
      queuedSlot.current = { date, start: slot.start };
      setQueue(result.state);
    })();
  }

  function chooseNoTime() {
    void leaveQueue();
    setStart(null);
    setNoTime(true);
    setError(null);
    setNotice(null);
    setDetailOpen(true);
  }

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
          void leaveQueueAction({
            slug,
            date: held.date,
            start: held.start,
            token: token.current,
          });
          setQueue(null);
          setDetailOpen(false);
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
    // A double click must book once, even before the pending render lands.
    if (submitting.current) return;

    const service = services.find((entry) => entry.id === serviceId);
    if (!service) {
      setError("Choose a service.");
      return;
    }

    const meeting = meetingMethods.find((method) => method.id === meetingId);
    if (!meeting) {
      setError("Choose how you'll meet.");
      return;
    }

    submitting.current = true;
    setError(null);
    startTransition(async () => {
      const result = await createBookingAction({
        slug,
        date: day.date,
        start: start ?? null,
        name: String(formData.get("name") ?? ""),
        phone: String(formData.get("phone") ?? ""),
        email: String(formData.get("email") ?? ""),
        meeting: meeting.id,
        serviceId: service.id,
        formStartedAt: startedAt.current,
        isTest: testMode,
        token: token.current,
        notes: String(formData.get("notes") ?? ""),
        website: String(formData.get("website") ?? ""),
      });

      submitting.current = false;
      if (result.error) {
        setError(result.error);
        return;
      }
      queuedSlot.current = null;
      setQueue(null);
      setDetailOpen(false);
      setConfirmed({
        when: result.when ?? "",
        managePath: result.managePath ?? null,
        start: start ?? null,
        meetingMethod: result.meetingMethod ?? null,
        serviceName: service.name,
        ics: result.ics ?? null,
      });
    });
  }

  if (confirmed) {
    const icsHref = confirmed.ics
      ? `data:text/calendar;charset=utf-8,${encodeURIComponent(confirmed.ics)}`
      : null;
    // The booking is always confirmed in the business timezone; a visitor who
    // picked another zone sees that clock as a second line.
    const businessWhen = confirmed.start
      ? whenInZone(confirmed.start, businessTimeZone)
      : confirmed.when;
    const visitorWhen =
      confirmed.start !== null && visitorZone !== businessTimeZone
        ? whenInZone(confirmed.start, visitorZone)
        : null;

    return (
      <div className="rounded-card border border-hairline bg-raised px-4 py-6 sm:px-6">
        <div className="flex items-start gap-3">
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={logoUrl}
              alt=""
              width={48}
              height={48}
              className="h-12 w-12 shrink-0 rounded-control object-contain"
            />
          ) : null}
          <div className="min-w-0 space-y-2">
            <CheckCircle2 className="size-5 text-ok" aria-hidden />
            <h1 className="text-xl font-semibold break-words text-ink">
              {testMode ? "Test booking saved" : "You are booked"}
            </h1>
            <p className="text-sm break-words text-muted">{businessName}</p>
            {!testMode ? <p className="text-sm text-ink">{BOOKING_CONFIRMATION}</p> : null}
          </div>
        </div>

        {testMode ? (
          <p className="mt-3 text-sm text-muted">
            This booking is on the business calendar with a Test badge. No workflow runs and nothing
            is sent.
          </p>
        ) : null}

        <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-[0.6875rem] uppercase tracking-wide text-muted">When</dt>
            <dd className="mt-0.5 font-medium break-words text-ink">{businessWhen}</dd>
            {confirmed.start ? (
              <dd className="mt-0.5 text-xs break-words text-muted">
                Times are in {businessTimeZone}
              </dd>
            ) : null}
            {visitorWhen ? (
              <dd className="mt-0.5 text-xs break-words text-muted">
                {visitorWhen} your time
              </dd>
            ) : null}
          </div>
          {confirmed.serviceName ? (
            <div>
              <dt className="text-[0.6875rem] uppercase tracking-wide text-muted">Service</dt>
              <dd className="mt-0.5 font-medium break-words text-ink">{confirmed.serviceName}</dd>
            </div>
          ) : null}
          <div>
            <dt className="text-[0.6875rem] uppercase tracking-wide text-muted">Visit length</dt>
            <dd className="mt-0.5 font-medium text-ink">{durationLabel(slotMinutes)}</dd>
          </div>
          {confirmed.meetingMethod ? (
            <div>
              <dt className="text-[0.6875rem] uppercase tracking-wide text-muted">How you'll meet</dt>
              <dd className="mt-0.5 font-medium text-ink">{confirmed.meetingMethod.label}</dd>
              <dd className="mt-0.5 text-xs break-words text-muted">
                <MethodDetails method={confirmed.meetingMethod} />
              </dd>
            </div>
          ) : null}
        </dl>

        <p className="mt-5 text-sm break-words text-ink">
          {testMode
            ? "Nothing else happens, because this was a test."
            : confirmed.managePath
              ? "The business has this booking. Use the link below to change or cancel it."
              : businessPhone
                ? `The business has this booking. If you need to change it, call ${businessPhone}.`
                : "The business has this booking in its calendar."}
        </p>

        {confirmed.managePath ? (
          <a
            href={confirmed.managePath}
            className="mt-4 inline-flex min-h-11 items-center text-sm text-accent hover:underline"
          >
            Change or cancel this booking
          </a>
        ) : null}

        {icsHref ? (
          <a
            download="booking.ics"
            href={icsHref}
            className="mt-4 inline-flex min-h-11 items-center text-sm text-accent hover:underline"
          >
            Add to calendar
          </a>
        ) : null}
      </div>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Card className="lg:col-span-3">
        <CardBody className="space-y-4">
          <div className="flex items-center gap-3">
            {logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={logoUrl}
                alt=""
                width={56}
                height={56}
                className="h-14 w-14 shrink-0 rounded-control object-contain"
              />
            ) : null}
            <div className="min-w-0">
              <h1 className="text-xl font-semibold break-words text-ink sm:text-2xl">
                {businessName}
              </h1>
              <p className="text-sm text-muted">Book an appointment</p>
            </div>
          </div>

          <dl className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-ink">
            <div className="flex items-center gap-2">
              <Clock3 className="size-4 shrink-0 text-accent" aria-hidden />
              <dt className="text-muted">Visit length</dt>
              <dd className="font-medium">{durationLabel(slotMinutes)}</dd>
            </div>
            <div className="flex items-start gap-2">
              <Globe className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
              <dt className="sr-only">Time zone</dt>
              <dd className="break-words">
                Times are in {visitorZone}
                {visitorZone !== businessTimeZone
                  ? ` (business time is ${businessTimeZone})`
                  : ""}
              </dd>
            </div>
          </dl>

          {hoursSummary ? (
            <p className="flex items-start gap-2 text-sm text-ink">
              <CalendarClock className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
              <span className="break-words">{hoursSummary}</span>
            </p>
          ) : (
            <p className="text-sm text-muted">{BOOKING_NO_HOURS}</p>
          )}

          {upcomingDaysOff.length > 0 ? (
            <div className="space-y-1 border-t border-hairline pt-3">
              <p className="flex items-center gap-2 text-xs font-medium text-muted">
                <CalendarOff className="size-4 shrink-0 text-accent" aria-hidden />
                Upcoming days off
              </p>
              <ul className="space-y-1 pl-6 text-xs text-muted">
                {upcomingDaysOff.map((entry) => (
                  <li key={entry.date} className="break-words">
                    {entry.label}
                    {entry.note ? ` · ${entry.note}` : ""}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </CardBody>
      </Card>

      {intro ? (
        <p className="whitespace-pre-line rounded-card border border-hairline bg-raised px-5 py-4 text-sm text-ink lg:col-span-3">
          {intro}
        </p>
      ) : null}
      <Card>
        <CardBody className="space-y-4">
          <div className="space-y-2">
            <h2 className="text-sm font-semibold text-ink">Choose a service</h2>
            <div role="group" aria-label="Choose a service" className="space-y-1.5">
              {services.map((service) => (
                <button
                  key={service.id}
                  type="button"
                  aria-pressed={serviceId === service.id}
                  onClick={() => {
                    setServiceId(service.id);
                    setError(null);
                  }}
                  className={`flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-control border px-3 py-2 text-left text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${choiceClass(
                    serviceId === service.id,
                  )}`}
                >
                  <span className="min-w-0 break-words">{service.name}</span>
                  {service.priceLabel ? (
                    <span className="shrink-0 text-xs tabular-nums text-muted">
                      {service.priceLabel}
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
          </div>

          <Select
            label="Time zone"
            value={visitorZone}
            onChange={setVisitorZone}
            options={ZONE_OPTIONS.map((zone) => ({ value: zone, label: zone }))}
            size="sm"
          />
        </CardBody>
      </Card>

      {/* On a phone the month takes the full width, so seven day cells stay a
          44 px press target instead of shrinking to the card's inner width. */}
      <Card className="max-sm:-mx-3 max-sm:rounded-none max-sm:border-x-0">
        <CardBody className="space-y-3 max-sm:px-1">
          <BookingMonthCalendar
            month={month}
            days={days}
            today={today}
            selectedDate={date}
            loading={monthLoading}
            failed={monthError !== null}
            businessName={businessName}
            onMonthChange={(next) => void changeMonth(next)}
            onSelect={chooseDay}
          />
          {monthError ? (
            <p role="alert" className="text-sm text-danger">
              {monthError}
            </p>
          ) : null}
        </CardBody>
      </Card>

      <Card>
        <CardBody className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold text-ink">Pick a time</h2>
            {day ? <span className="text-xs text-muted">{day.longLabel}</span> : null}
          </div>

          {day ? (
            <>
              {day.remaining !== null ? (
                <p className="text-xs text-muted">{spotsLabel(day.remaining)}</p>
              ) : null}

              {notice ? (
                <p
                  role="status"
                  className="rounded-control border border-hairline bg-raised px-3 py-2 text-sm text-ink"
                >
                  {notice}
                </p>
              ) : null}

              <div className="space-y-2">
                {!day.hourRequired ? (
                  <button
                    type="button"
                    aria-pressed={noTime}
                    onClick={chooseNoTime}
                    className={`min-h-11 w-full cursor-pointer rounded-control border px-3 py-2 text-left text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${choiceClass(noTime)}`}
                  >
                    No time
                  </button>
                ) : null}
                {day.slots.map((slot) => {
                  const enteringThis = queueEntering && slot.start === start;
                  return (
                    <button
                      key={slot.start}
                      type="button"
                      aria-pressed={slot.start === start && !noTime}
                      aria-busy={enteringThis}
                      disabled={enteringThis}
                      onClick={() => chooseTime(slot)}
                      className={`flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-control border px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-default ${choiceClass(
                        slot.start === start && !noTime,
                      )}`}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        {enteringThis ? (
                          <Loader2 className="size-3 animate-spin" aria-hidden />
                        ) : null}
                        {timeInZone(slot.start, visitorZone)}
                      </span>
                      {slot.remaining !== null ? (
                        <span className="text-xs text-muted">{spotsLabel(slot.remaining)}</span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted">Pick a date to see times.</p>
          )}
        </CardBody>
      </Card>

      <dialog
        ref={dialogRef}
        aria-labelledby="booking-detail-title"
        onCancel={closeDetail}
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
              onClick={closeDetail}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-control text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-5 py-4">
            {queueEntering ? (
              <div className="space-y-3 rounded-card border border-hairline bg-raised px-4 py-4">
                {day ? <p className="text-sm font-medium text-ink">{day.longLabel}</p> : null}
                <p role="status" className="inline-flex items-center gap-2 text-sm text-ink">
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                  Checking that time…
                </p>
              </div>
            ) : waiting && queue ? (
              <div className="space-y-3 rounded-card border border-hairline bg-raised px-4 py-4">
                {day ? <p className="text-sm font-medium text-ink">{day.longLabel}</p> : null}
                <p role="status" className="text-sm text-ink">
                  {queue.inside} {queue.inside === 1 ? "person is" : "people are"} booking{" "}
                  {hourLabel} right now. You are {ordinal(queue.position)} in line. We will
                  let you in as soon as a spot opens.
                </p>
                <Button type="button" variant="secondary" size="sm" onClick={closeDetail}>
                  Choose another time
                </Button>
              </div>
            ) : day ? (
              <div className="space-y-4">
                <dl className="grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <dt className="text-[0.6875rem] uppercase tracking-wide text-muted">Business</dt>
                    <dd className="mt-0.5 font-medium text-ink">{businessName}</dd>
                  </div>
                  {chosenService ? (
                    <div>
                      <dt className="text-[0.6875rem] uppercase tracking-wide text-muted">Service</dt>
                      <dd className="mt-0.5 font-medium break-words text-ink">
                        {chosenService.name}
                      </dd>
                    </div>
                  ) : null}
                  <div>
                    <dt className="text-[0.6875rem] uppercase tracking-wide text-muted">Visit length</dt>
                    <dd className="mt-0.5 font-medium text-ink">{durationLabel(slotMinutes)}</dd>
                  </div>
                  <div>
                    <dt className="text-[0.6875rem] uppercase tracking-wide text-muted">Date</dt>
                    <dd className="mt-0.5 font-medium text-ink">{day.longLabel}</dd>
                    {visitorDay ? <dd className="text-xs text-muted">{visitorDay} your time</dd> : null}
                  </div>
                  {slotLabel || noTime ? (
                    <div>
                      <dt className="text-[0.6875rem] uppercase tracking-wide text-muted">Time</dt>
                      <dd className="mt-0.5 font-medium text-ink">{slotLabel ?? "No time"}</dd>
                      {selectedSlot && slotLabel !== selectedSlot.label ? (
                        <dd className="text-xs text-muted">
                          {timeInZone(selectedSlot.start, businessTimeZone)} business time
                        </dd>
                      ) : null}
                    </div>
                  ) : null}
                </dl>

                {notice ? (
                  <p
                    role="status"
                    className="rounded-control border border-hairline bg-raised px-3 py-2 text-sm text-ink"
                  >
                    {notice}
                  </p>
                ) : null}

                <div className="space-y-2">
                  <p className="text-xs font-medium text-muted">How you'll meet</p>
                  {soloMeeting ? (
                    <p className="text-sm text-ink">{soloMeeting.label}</p>
                  ) : (
                    <div role="group" aria-label="How you'll meet" className="space-y-1.5">
                      {meetingMethods.map((method) => (
                        <button
                          key={method.id}
                          type="button"
                          aria-pressed={meetingId === method.id}
                          onClick={() => {
                            setMeetingId(method.id);
                            setError(null);
                          }}
                          className={`min-h-11 w-full cursor-pointer rounded-control border px-3 py-2 text-left text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${choiceClass(
                            meetingId === method.id,
                          )}`}
                        >
                          {method.label}
                        </button>
                      ))}
                    </div>
                  )}
                  {chosenMeeting ? (
                    <p className="text-xs text-muted">
                      <MethodDetails method={chosenMeeting} />
                    </p>
                  ) : null}
                </div>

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
                  <PhoneInput label="Phone" name="phone" required />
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
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-muted">Anything to add? (optional)</span>
                    <textarea
                      name="notes"
                      rows={3}
                      maxLength={500}
                      className="field-sizing-content w-full rounded-control border border-hairline bg-raised px-3 py-2 text-sm text-ink outline-none focus-visible:border-accent"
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
                    disabled={pending || queueEntering}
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
