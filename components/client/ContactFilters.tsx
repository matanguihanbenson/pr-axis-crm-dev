"use client";

import Link from "next/link";
import { Checkbox, Select } from "@/components/ui/Input";
import { Card, CardBody } from "@/components/ui/Card";
import { LiveSearchField } from "@/components/shared/LiveSearchField";
import { useFilterUrl } from "@/components/shared/useFilterUrl";

/** Contacts filters write to the URL as they change, so there is no Filter button. */
export function ContactFilters({
  companies,
  tags,
  initial,
}: {
  companies: { id: string; name: string }[];
  tags: string[];
  initial: { q: string; company: string; tag: string; showDeleted: boolean };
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
          label="Company"
          value={initial.company}
          options={[
            { value: "", label: "All companies" },
            ...companies.map((company) => ({ value: company.id, label: company.name })),
          ]}
          onChange={(value) => push({ company: value }, { resetPage: true })}
          className="w-40"
        />
        <Select
          label="Tag"
          value={initial.tag}
          options={[
            { value: "", label: "All tags" },
            ...tags.map((tag) => ({ value: tag, label: tag })),
          ]}
          onChange={(value) => push({ tag: value }, { resetPage: true })}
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
        <Link href="/leads" className="ml-auto pb-2 text-xs text-accent hover:underline">
          Add a lead
        </Link>
      </CardBody>
    </Card>
  );
}
