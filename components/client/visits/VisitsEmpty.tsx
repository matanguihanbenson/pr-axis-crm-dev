import { CalendarDays } from "lucide-react";
import { EmptyState } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/Button";
import type { VisitStatusFilter, VisitsView } from "@/lib/visits-words";
import { visitsCopy, visitsEmptyFilterLine } from "@/lib/visits-words";
import { DEFAULT_WORK_WORD, workWords } from "@/lib/visit-words";

export function VisitsEmpty({
  filtering,
  hasAny,
  view,
  clearHref,
  statusFilter = null,
  serviceSelected = false,
  contactSelected = false,
  rangeActive = false,
  workWord = DEFAULT_WORK_WORD,
}: {
  filtering: boolean;
  hasAny: boolean;
  view: VisitsView;
  clearHref: string;
  statusFilter?: VisitStatusFilter | null;
  serviceSelected?: boolean;
  contactSelected?: boolean;
  rangeActive?: boolean;
  workWord?: unknown;
}) {
  const copy = visitsCopy(workWord);
  const words = workWords(workWord);
  if (filtering) {
    const line = visitsEmptyFilterLine({
      statusFilter,
      serviceSelected,
      contactSelected,
      rangeActive,
      workWord,
    });
    return (
      <EmptyState
        headingLevel={2}
        icon={CalendarDays}
        title={`No matching ${words.lowerMany}`}
        description={line ?? copy.emptyFilter}
        action={<Button href={clearHref}>{copy.clearFilters}</Button>}
      />
    );
  }
  if (!hasAny) {
    return (
      <EmptyState
        headingLevel={2}
        icon={CalendarDays}
        title={`No ${words.lowerMany} yet`}
        description={copy.emptyBusiness}
        action={<Button href="/calendar">{copy.openCalendar}</Button>}
      />
    );
  }
  return (
    <EmptyState
      headingLevel={2}
      icon={CalendarDays}
      title={view === "upcoming" ? `No upcoming ${words.lowerMany}` : `No past ${words.lowerMany}`}
      description={view === "upcoming" ? copy.emptyUpcoming : copy.emptyEarlier}
      action={<Button href="/calendar">{copy.openCalendar}</Button>}
    />
  );
}
