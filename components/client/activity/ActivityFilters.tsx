"use client";

import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Input";
import { ViewSwitcher } from "@/components/shared/ViewSwitcher";
import { useFilterUrl } from "@/components/shared/useFilterUrl";
import {
  ACTIVITY_COPY,
  ACTIVITY_TYPE_FILTERS,
  activityListHref,
  type ActivityTypeFilter,
} from "@/lib/activity-list";

export function ActivityFilters({
  type,
  person,
  people,
  hasFilter,
}: {
  type: ActivityTypeFilter;
  person: string;
  people: readonly string[];
  hasFilter: boolean;
}) {
  const push = useFilterUrl();

  return (
    <div className="min-w-0 space-y-3">
      <ViewSwitcher
        label={ACTIVITY_COPY.typeLabel}
        items={ACTIVITY_TYPE_FILTERS.map((entry) => ({
          value: entry.key,
          label: entry.label,
          href: activityListHref({ type: entry.key, person }),
          isActive: entry.key === type,
        }))}
      />
      <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end">
        <Select
          label={ACTIVITY_COPY.personLabel}
          value={person}
          options={[
            { value: "", label: ACTIVITY_COPY.anyPerson },
            ...people.map((name) => ({ value: name, label: name })),
          ]}
          onChange={(value) => push({ person: value || null }, { resetPage: true })}
          className="w-full min-w-0 sm:w-52"
        />
        {hasFilter ? (
          <Button
            href="/activity"
            variant="ghost"
            size="sm"
            className="min-h-11 self-start sm:self-auto"
          >
            {ACTIVITY_COPY.clearFilters}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
