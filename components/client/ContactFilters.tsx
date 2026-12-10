"use client";

import { Checkbox, Select } from "@/components/ui/Input";
import { Card, CardBody } from "@/components/ui/Card";
import { LiveSearchField } from "@/components/shared/LiveSearchField";
import { useFilterUrl } from "@/components/shared/useFilterUrl";

/** Contacts filters write to the URL as they change, so there is no Filter button. */
export function ContactFilters({
  stages,
  sources,
  initial,
}: {
  stages: string[];
  sources: { value: string; label: string }[];
  initial: { q: string; stage: string; source: string; showDeleted: boolean };
}) {
  const push = useFilterUrl();

  return (
    <Card className="mb-4">
      <CardBody className="flex flex-wrap items-end gap-3 p-4">
        <LiveSearchField
          param="q"
          initial={initial.q}
          label="Search contacts"
          placeholder="Name, phone, or email"
          showLabel
          className="min-w-40 flex-1"
        />
        <Select
          label="Stage"
          value={initial.stage}
          options={[
            { value: "", label: "All stages" },
            ...stages.map((name) => ({ value: name, label: name })),
          ]}
          onChange={(value) => push({ stage: value }, { resetPage: true })}
          className="w-40"
        />
        <Select
          label="Source"
          value={initial.source}
          options={[{ value: "", label: "All sources" }, ...sources]}
          onChange={(value) => push({ source: value }, { resetPage: true })}
          className="w-40"
        />
        {/* The row ends on the same baseline as the selects beside it. */}
        <div>
          <Checkbox
            label="Show deleted"
            name="deleted"
            defaultChecked={initial.showDeleted}
            onChange={(checked) => push({ deleted: checked ? "1" : null }, { resetPage: true })}
          />
        </div>
      </CardBody>
    </Card>
  );
}
