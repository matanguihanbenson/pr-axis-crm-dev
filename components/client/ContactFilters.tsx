"use client";

import { CardBody } from "@/components/ui/Card";
import Link from "next/link";
import { Checkbox, Select } from "@/components/ui/Input";
import { SearchField } from "@/components/shared/SearchField";

/** Contacts filters change the client view and keep the URL shareable. */
export function ContactFilters({
  companies,
  tags,
  value,
  search,
  onSearchChange,
  onChange,
  onClear,
}: {
  companies: { id: string; name: string }[];
  tags: string[];
  value: { company: string; tag: string; showDeleted: boolean; showArchived: boolean };
  search: string;
  onSearchChange: (value: string) => void;
  onChange: (value: { company: string; tag: string; showDeleted: boolean; showArchived: boolean }) => void;
  onClear: () => void;
}) {
  const activeFilters = Boolean(
    search.trim() || value.company || value.tag || value.showDeleted || value.showArchived,
  );
  return (
    <fieldset aria-label="Search contacts" className="grid min-w-0 grid-cols-1 items-end gap-3 @sm:grid-cols-2 @4xl:grid-cols-6">
      <SearchField
        label="Search contacts"
        value={search}
        onChange={onSearchChange}
        placeholder="Name, email, phone, or company"
        showLabel
        className="min-w-0 @sm:col-span-2"
      />
      <Select
        label="Company"
        value={value.company}
        options={[
          { value: "", label: "All companies" },
          ...companies.map((company) => ({ value: company.id, label: company.name })),
        ]}
        onChange={(company) => onChange({ ...value, company })}
        className="min-w-0 @4xl:col-span-2 @5xl:col-span-1"
      />
      <Select
        label="Tag"
        value={value.tag}
        options={[
          { value: "", label: "All tags" },
          ...tags.map((tag) => ({ value: tag, label: tag })),
        ]}
        onChange={(tag) => onChange({ ...value, tag })}
        className="min-w-0 @4xl:col-span-2 @5xl:col-span-1"
      />
      <CardBody flush className="col-span-full flex flex-wrap items-center justify-between gap-x-3 gap-y-1 @5xl:col-span-2">
        <div className="flex flex-wrap items-center gap-x-4">
          <Checkbox
            key={String(value.showDeleted)}
            label="Show deleted"
            name="deleted"
            defaultChecked={value.showDeleted}
            onChange={(showDeleted) => onChange({ ...value, showDeleted })}
          />
          <Checkbox
            key={String(value.showArchived)}
            label="Show archived"
            name="archived"
            defaultChecked={value.showArchived}
            onChange={(showArchived) => onChange({ ...value, showArchived })}
          />
        </div>
        <div className="flex flex-wrap items-center gap-x-3">
          {activeFilters ? (
            <button
              type="button"
              onClick={onClear}
              className="touch-target inline-flex min-h-11 items-center text-sm text-accent hover:underline"
            >
              Clear filters
            </button>
          ) : null}
          <Link href="/leads" className="touch-target inline-flex min-h-11 items-center text-sm text-accent hover:underline">
            Add a lead
          </Link>
        </div>
      </CardBody>
    </fieldset>
  );
}
