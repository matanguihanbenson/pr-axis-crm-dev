"use client";

import { CalendarDays, ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { EmptyState } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/Button";
import type { BookingDay } from "@/lib/booking";
import { BOOKING_NO_FIT } from "@/lib/booking-link";
import { WEEKDAY_LABELS, monthRange, shiftMonth } from "@/lib/utils/calendar-week";
import { formatMonth } from "@/lib/utils/format";

export function BookingMonthCalendar({
  month,
  days,
  today,
  selectedDate,
  loading,
  failed,
  businessName,
  onMonthChange,
  onSelect,
}: {
  month: string;
  days: BookingDay[];
  today: string;
  selectedDate: string | null;
  loading: boolean;
  failed: boolean;
  businessName: string;
  onMonthChange: (month: string) => void;
  onSelect: (date: string) => void;
}) {
  const byDate = new Map(days.map((day) => [day.date, day]));
  const { weeks } = monthRange(month);
  const empty = !loading && !failed && days.length === 0;

  return (
    <div className="space-y-3" aria-busy={loading}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-ink">{formatMonth(month)}</h2>
        <div className="flex items-center gap-1">
          {loading ? <Loader2 className="size-4 animate-spin text-muted" aria-hidden /> : null}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            iconOnly
            aria-label="Previous month"
            disabled={loading}
            onClick={() => onMonthChange(shiftMonth(month, -1))}
            icon={<ChevronLeft className="size-4" aria-hidden />}
          />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={loading}
            onClick={() => onMonthChange(today.slice(0, 7))}
          >
            Today
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            iconOnly
            aria-label="Next month"
            disabled={loading}
            onClick={() => onMonthChange(shiftMonth(month, 1))}
            icon={<ChevronRight className="size-4" aria-hidden />}
          />
        </div>
      </div>

      <div className="-mx-1 grid grid-cols-7 gap-0 text-center sm:mx-0 sm:gap-1">
        {WEEKDAY_LABELS.map((label) => (
          <span key={label} className="text-[0.6875rem] uppercase text-muted">
            {label}
          </span>
        ))}
        {weeks.flat().map((date) => {
          const inMonth = date.startsWith(month);
          const day = byDate.get(date);
          // A time is required here, so a day with nothing bookable is not offered.
          const open =
            inMonth &&
            day !== undefined &&
            !day.full &&
            (day.hourRequired === false || day.slots.length > 0);
          if (!inMonth) return <span key={date} />;
          return (
            <button
              key={date}
              type="button"
              aria-pressed={date === selectedDate}
              aria-disabled={!open}
              disabled={!open || loading}
              onClick={() => onSelect(date)}
              className={[
                "relative h-11 min-h-11 w-full cursor-pointer rounded-control text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-default",
                date === selectedDate
                  ? "border border-accent bg-raised font-medium text-ink"
                  : open
                    ? "border border-transparent text-ink hover:bg-raised"
                    : "border border-transparent text-muted opacity-50",
                date === today ? "ring-1 ring-accent/40" : "",
              ].join(" ")}
            >
              {Number(date.slice(8, 10))}
            </button>
          );
        })}
      </div>

      {empty ? (
        <EmptyState
          compact
          icon={CalendarDays}
          title={BOOKING_NO_FIT}
          description={`Pick another month, or call ${businessName} to book.`}
        />
      ) : null}
    </div>
  );
}
