"use client";

import { Select } from "@/components/ui/Input";
import { LiveSearchField } from "@/components/shared/LiveSearchField";
import { useFilterUrl } from "@/components/shared/useFilterUrl";

/** Support filters write to the URL as they change, so there is no Apply button. */
export function SupportFilters({
  statuses,
  initial,
}: {
  statuses: readonly string[];
  initial: { q: string; status: string };
}) {
  const push = useFilterUrl();

  return (
    <fieldset aria-label="Ticket filters" className="flex min-w-0 flex-wrap items-end gap-3 border-b border-hairline p-4">
      <LiveSearchField
        param="q"
        initial={initial.q}
        label="Search"
        placeholder="Title or ticket number"
        className="min-w-40 flex-1"
      />
      <Select
        label="Status"
        value={initial.status}
        options={[
          { value: "", label: "All statuses" },
          ...statuses.map((value) => ({ value, label: value })),
        ]}
        onChange={(value) => push({ status: value })}
        className="w-full sm:w-44"
      />
    </fieldset>
  );
}
