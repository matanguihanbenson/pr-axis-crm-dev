"use client";

import { Select } from "@/components/ui/Input";
import { LiveSearchField } from "@/components/shared/LiveSearchField";
import { useFilterUrl } from "@/components/shared/useFilterUrl";
import { VISITS_COPY } from "@/lib/visits-words";

export function VisitsFilters({
  people,
  services,
  initial,
}: {
  people: { id: string; label: string }[];
  services: { id: string; name: string }[];
  initial: { staff: string; service: string; q: string };
}) {
  const push = useFilterUrl();

  return (
    <fieldset
      aria-label="Filter visits"
      className="grid min-w-0 grid-cols-1 items-end gap-3 @sm:grid-cols-2 @4xl:grid-cols-4"
    >
      <LiveSearchField
        param="q"
        initial={initial.q}
        label={VISITS_COPY.searchLabel}
        placeholder={VISITS_COPY.searchPlaceholder}
        showLabel
        className="min-w-0 @sm:col-span-2"
      />
      <Select
        label="Served by"
        value={initial.staff}
        options={[
          { value: "", label: VISITS_COPY.everyone },
          ...people.map((person) => ({ value: person.id, label: person.label })),
        ]}
        onChange={(value) => push({ staff: value }, { resetPage: true })}
        className="min-w-0"
      />
      <Select
        label="Service"
        value={initial.service}
        options={[
          { value: "", label: VISITS_COPY.allServices },
          ...services.map((service) => ({ value: service.id, label: service.name })),
        ]}
        onChange={(value) => push({ service: value }, { resetPage: true })}
        className="min-w-0"
      />
    </fieldset>
  );
}
