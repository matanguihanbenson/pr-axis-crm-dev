"use client";

import { Select } from "@/components/ui/Input";
import { LiveSearchField } from "@/components/shared/LiveSearchField";
import { useFilterUrl } from "@/components/shared/useFilterUrl";
import {
  VISIT_RANGE_OPTIONS,
  visitsCopy,
  type VisitStatusFilter,
} from "@/lib/visits-words";
import { DEFAULT_WORK_WORD, workWords } from "@/lib/visit-words";

export function VisitsFilters({
  people,
  services,
  initial,
  workWord = DEFAULT_WORK_WORD,
}: {
  people: { id: string; label: string }[];
  services: { id: string; name: string }[];
  initial: { staff: string; service: string; q: string; status?: string; range?: string };
  workWord?: unknown;
}) {
  const push = useFilterUrl();
  const copy = visitsCopy(workWord);
  const words = workWords(workWord);
  const showService = services.length > 1;

  return (
    <fieldset
      aria-label={`Filter ${words.lowerMany}`}
      className="grid min-w-0 grid-cols-1 items-end gap-3 @sm:grid-cols-2 @4xl:grid-cols-6"
    >
      <LiveSearchField
        param="q"
        initial={initial.q}
        label={copy.searchLabel}
        placeholder={copy.searchPlaceholder}
        showLabel
        className="min-w-0 @sm:col-span-2"
      />
      <Select
        label="Handled by"
        value={initial.staff}
        options={[
          { value: "", label: copy.everyone },
          ...people.map((person) => ({ value: person.id, label: person.label })),
        ]}
        onChange={(value) => push({ staff: value, earlierPage: null }, { resetPage: true })}
        className="min-w-0"
      />
      <Select
        label={copy.statusLabel}
        value={initial.status ?? ""}
        options={[
          { value: "", label: copy.allStatuses },
          ...(["completed", "upcoming", "cancelled"] as VisitStatusFilter[]).map((status) => ({
            value: status,
            label:
              status === "completed"
                ? "Completed"
                : status === "upcoming"
                  ? "Coming up"
                  : "Cancelled",
          })),
        ]}
        onChange={(value) => push({ status: value, earlierPage: null }, { resetPage: true })}
        className="min-w-0"
      />
      <Select
        label={copy.dateRangeLabel}
        value={initial.range ?? ""}
        options={[...VISIT_RANGE_OPTIONS]}
        onChange={(value) => push({ range: value, earlierPage: null }, { resetPage: true })}
        className="min-w-0"
      />
      {showService ? (
        <Select
          label="Service"
          value={initial.service}
          options={[
            { value: "", label: copy.allServices },
            ...services.map((service) => ({ value: service.id, label: service.name })),
          ]}
          onChange={(value) => push({ service: value, earlierPage: null }, { resetPage: true })}
          className="min-w-0"
        />
      ) : null}
    </fieldset>
  );
}
