"use client";

import { CardBody } from "@/components/ui/Card";
import Link from "next/link";
import { Checkbox, Select } from "@/components/ui/Input";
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
    <fieldset aria-label="Search contacts" className="grid min-w-0 grid-cols-1 items-end gap-3 @sm:grid-cols-2 @4xl:grid-cols-6">
      <LiveSearchField
        param="q"
        initial={initial.q}
        label="Search contacts"
        placeholder="Name, phone, or email"
        showLabel
        className="min-w-0 @sm:col-span-2"
      />
      <Select
        label="Company"
        value={initial.company}
        options={[
          { value: "", label: "All companies" },
          ...companies.map((company) => ({ value: company.id, label: company.name })),
        ]}
        onChange={(value) => push({ company: value }, { resetPage: true })}
        className="min-w-0 @4xl:col-span-2 @5xl:col-span-1"
      />
      <Select
        label="Tag"
        value={initial.tag}
        options={[
          { value: "", label: "All tags" },
          ...tags.map((tag) => ({ value: tag, label: tag })),
        ]}
        onChange={(value) => push({ tag: value }, { resetPage: true })}
        className="min-w-0 @4xl:col-span-2 @5xl:col-span-1"
      />
      <CardBody flush className="col-span-full flex flex-wrap items-center justify-between gap-x-3 gap-y-1 @5xl:col-span-2">
        <Checkbox
          label="Show deleted"
          name="deleted"
          defaultChecked={initial.showDeleted}
          onChange={(checked) => push({ deleted: checked ? "on" : null }, { resetPage: true })}
        />
        <Link href="/leads" className="inline-flex min-h-9 items-center text-sm text-accent hover:underline">
          Add a lead
        </Link>
      </CardBody>
    </fieldset>
  );
}
