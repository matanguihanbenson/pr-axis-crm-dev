"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { AppointmentMonth } from "@/components/client/AppointmentMonth";
import { VisitDialog, type VisitFormValues } from "@/components/client/VisitDialog";
import { Button } from "@/components/ui/Button";
import { loadCalendarMonthAction } from "@/app/(client)/calendar/actions";
import {
  CALENDAR_MONTH_CACHE_LIMIT,
  CALENDAR_MONTH_COPY,
  CALENDAR_MONTH_EVENT,
  calendarMonthHref,
  createCalendarMonthLoader,
  isCalendarMonth,
  isPlainClick,
  readCalendarMonthUrl,
  type CalendarMonthData,
} from "@/lib/calendar-month";
import type { Appointment } from "@/lib/db/types";
import { isDayKey, shiftMonth } from "@/lib/utils/calendar-week";
import { formatMonth } from "@/lib/utils/format";

export type CalendarMonthDialog = {
  visit: VisitFormValues | null;
  contacts: Array<{ id: string; name: string; phone?: string | null }>;
  services: Array<{ id: string; name: string }>;
  people: Array<{ id: string; label: string }>;
  defaultStartsAt: string;
};

export function CalendarMonthView({
  initialMonth,
  initialData,
  today,
  timeZone,
  bookingHref,
  bookingLink,
  initialOpenDay,
  workWord,
  dialog,
}: {
  initialMonth: string;
  initialData: CalendarMonthData;
  today: string;
  timeZone: string;
  bookingHref: string | null;
  bookingLink: string | null;
  initialOpenDay?: string;
  workWord: unknown;
  dialog: CalendarMonthDialog | null;
}) {
  const router = useRouter();
  const loaderRef = useRef<ReturnType<typeof createCalendarMonthLoader> | null>(null);
  if (!loaderRef.current) {
    const loader = createCalendarMonthLoader(
      (month) => loadCalendarMonthAction({ month }),
      CALENDAR_MONTH_CACHE_LIMIT,
    );
    loader.seed(initialData);
    loaderRef.current = loader;
  }
  const loader = loaderRef.current;

  const [month, setMonth] = useState(initialMonth);
  const [data, setData] = useState<CalendarMonthData | null>(initialData);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeDay, setActiveDay] = useState<string | null>(
    initialOpenDay && isDayKey(initialOpenDay) && initialOpenDay.startsWith(`${initialMonth}-`)
      ? initialOpenDay
      : null,
  );
  const [dialogOpen, setDialogOpen] = useState(Boolean(dialog));

  const navSeq = useRef(0);
  const monthRef = useRef(month);
  monthRef.current = month;
  const activeDayRef = useRef(activeDay);
  activeDayRef.current = activeDay;
  const initialRef = useRef({ month: initialMonth, data: initialData, openDay: initialOpenDay });

  function navigateMonth(
    target: string,
    options: { day?: string | null; push?: boolean; refresh?: boolean; fromHistory?: boolean } = {},
  ) {
    if (!isCalendarMonth(target)) {
      setError(CALENDAR_MONTH_COPY.invalid);
      return;
    }
    const nextDay =
      options.day && isDayKey(options.day) && options.day.startsWith(`${target}-`)
        ? options.day
        : null;
    setError(null);
    setActiveDay(nextDay);
    setMonth(target);
    if (!options.fromHistory) {
      const href = calendarMonthHref(target, { day: nextDay });
      if (options.push) window.history.pushState(window.history.state, "", href);
      else window.history.replaceState(window.history.state, "", href);
    }

    const cached = options.refresh ? undefined : loader.cached(target);
    const seq = ++navSeq.current;
    if (cached) {
      setData(cached);
      setLoading(false);
      return;
    }

    setData(null);
    setLoading(true);
    void loader.load(target, { refresh: options.refresh }).then((result) => {
      if (seq !== navSeq.current) return;
      if (!result.ok) {
        setData(null);
        setLoading(false);
        setError(result.error);
        return;
      }
      setData(result.data);
      setLoading(false);
    });
  }

  useEffect(() => {
    const previous = initialRef.current;
    if (
      previous.data === initialData &&
      previous.month === initialMonth &&
      previous.openDay === initialOpenDay
    )
      return;
    initialRef.current = { month: initialMonth, data: initialData, openDay: initialOpenDay };
    loader.seed(initialData);
    setMonth(initialMonth);
    setData(initialData);
    setLoading(false);
    setError(null);
    setActiveDay(
      initialOpenDay && isDayKey(initialOpenDay) && initialOpenDay.startsWith(`${initialMonth}-`)
        ? initialOpenDay
        : null,
    );
  }, [initialData, initialMonth, initialOpenDay, loader]);

  useEffect(() => {
    setDialogOpen(Boolean(dialog));
  }, [dialog]);

  useEffect(() => {
    if (loading || error || !data || data.month !== month) return;
    loader.prefetch(shiftMonth(month, -1));
    loader.prefetch(shiftMonth(month, 1));
  }, [data, loading, error, month, loader]);

  useEffect(() => {
    function onPopState() {
      const parsed = readCalendarMonthUrl(window.location.href);
      if (!parsed) {
        router.refresh();
        return;
      }
      if (parsed.month === monthRef.current) return;
      navigateMonth(parsed.month, { day: parsed.day, fromHistory: true });
    }
    function onMonthRequest(event: Event) {
      const detail = (event as CustomEvent<{ month?: string; day?: string | null }>).detail;
      if (!detail?.month) return;
      navigateMonth(detail.month, { day: detail.day ?? null, push: true });
    }
    window.addEventListener("popstate", onPopState);
    window.addEventListener(CALENDAR_MONTH_EVENT, onMonthRequest);
    return () => {
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener(CALENDAR_MONTH_EVENT, onMonthRequest);
    };
  }, [router]);

  function goMonth(delta: number, event: React.MouseEvent<HTMLButtonElement>) {
    if (!isPlainClick(event)) return;
    event.preventDefault();
    navigateMonth(shiftMonth(month, delta), { push: true });
  }

  function closeDialog() {
    setDialogOpen(false);
    const href = calendarMonthHref(monthRef.current, { day: activeDayRef.current });
    window.history.replaceState(window.history.state, "", href);
  }

  function handleVisitSaved(result: {
    appointments?: Appointment[];
    contact?: { id: string; name: string };
  }) {
    if (result.appointments?.length) {
      loader.applySaved({ appointments: result.appointments, contact: result.contact ?? null, today });
      const updated = loader.cached(monthRef.current);
      if (updated) setData(updated);
    }
    closeDialog();
  }

  function handleAppointmentSaved(appointment: Appointment) {
    loader.applySaved({ appointments: [appointment], today });
    const updated = loader.cached(monthRef.current);
    if (updated) setData(updated);
  }

  const names = useMemo(() => new Map(Object.entries(data?.names ?? {})), [data]);
  const previousMonth = shiftMonth(month, -1);
  const nextMonth = shiftMonth(month, 1);
  const monthNav = (
    <div className="mb-3 flex items-center gap-2">
      <Button
        size="sm"
        href={calendarMonthHref(previousMonth)}
        aria-label="Previous month"
        iconOnly
        onClick={(event) => goMonth(-1, event)}
        icon={<ChevronLeft className="size-4" aria-hidden />}
      />
      <h2 className="min-w-0 flex-1 text-center text-sm font-semibold text-ink">
        {formatMonth(month)}
      </h2>
      <Button
        size="sm"
        href={calendarMonthHref(nextMonth)}
        aria-label="Next month"
        iconOnly
        onClick={(event) => goMonth(1, event)}
        icon={<ChevronRight className="size-4" aria-hidden />}
      />
    </div>
  );

  return (
    <>
      <AppointmentMonth
        month={month}
        monthNav={monthNav}
        appointments={data?.appointments ?? []}
        upcoming={data?.upcoming ?? []}
        markers={data?.markers ?? []}
        names={names}
        timeZone={timeZone}
        initialOpenDay={activeDay ?? undefined}
        bookingHref={bookingHref}
        bookingLink={bookingLink}
        weekHref="/calendar"
        editHref={(id) => calendarMonthHref(month, { day: activeDay, edit: id })}
        isLoading={loading}
        loadError={error}
        onRetry={() => navigateMonth(monthRef.current, { refresh: true, fromHistory: true })}
        onAppointmentSaved={handleAppointmentSaved}
      />
      {dialog && dialogOpen ? (
        <VisitDialog
          key={`${dialog.visit?.id ?? "new"}-${dialog.defaultStartsAt}`}
          open
          visit={dialog.visit}
          contacts={dialog.contacts}
          services={dialog.services}
          people={dialog.people}
          defaultStartsAt={dialog.defaultStartsAt}
          closeHref={calendarMonthHref(month, { day: activeDay })}
          workWord={workWord}
          onClose={closeDialog}
          onSaved={handleVisitSaved}
        />
      ) : null}
    </>
  );
}
