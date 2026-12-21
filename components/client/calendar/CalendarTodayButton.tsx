"use client";

import { Button } from "@/components/ui/Button";
import { CALENDAR_MONTH_EVENT, isPlainClick } from "@/lib/calendar-month";

/** Opens the current month in the client cache when the month view is on screen. */
export function CalendarTodayButton({
  href,
  month,
  day,
}: {
  href: string;
  month: string;
  day: string;
}) {
  function onClick(event: React.MouseEvent<HTMLButtonElement>) {
    if (!isPlainClick(event)) return;
    if (new URLSearchParams(window.location.search).get("view") !== "month") return;
    event.preventDefault();
    window.dispatchEvent(
      new CustomEvent(CALENDAR_MONTH_EVENT, { detail: { month, day } }),
    );
  }

  return (
    <Button size="sm" href={href} onClick={onClick}>
      Today
    </Button>
  );
}
