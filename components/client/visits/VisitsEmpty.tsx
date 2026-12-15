import { CalendarDays } from "lucide-react";
import { EmptyState } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/Button";
import type { VisitsView } from "@/lib/visits-words";
import { VISITS_COPY } from "@/lib/visits-words";

export function VisitsEmpty({
  filtering,
  hasAny,
  view,
  clearHref,
}: {
  filtering: boolean;
  hasAny: boolean;
  view: VisitsView;
  clearHref: string;
}) {
  if (filtering) {
    return (
      <EmptyState
        headingLevel={2}
        icon={CalendarDays}
        title="No matching visits"
        description={VISITS_COPY.emptyFilter}
        action={<Button href={clearHref}>{VISITS_COPY.clearFilters}</Button>}
      />
    );
  }
  if (!hasAny) {
    return (
      <EmptyState
        headingLevel={2}
        icon={CalendarDays}
        title="No visits yet"
        description={VISITS_COPY.emptyBusiness}
        action={<Button href="/calendar">{VISITS_COPY.openCalendar}</Button>}
      />
    );
  }
  return (
    <EmptyState
      headingLevel={2}
      icon={CalendarDays}
      title={view === "upcoming" ? "No upcoming visits" : "No past visits"}
      description={view === "upcoming" ? VISITS_COPY.emptyUpcoming : VISITS_COPY.emptyPast}
      action={<Button href="/calendar">{VISITS_COPY.openCalendar}</Button>}
    />
  );
}
