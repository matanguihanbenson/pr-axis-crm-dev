"use client";

import { useState } from "react";
import { AddLeadDialog } from "@/components/client/AddLeadDialog";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Input";
import { Card, CardBody } from "@/components/ui/Card";
import { SearchField } from "@/components/shared/SearchField";
import { cn } from "@/lib/utils/cn";

/**
 * The Leads toolbar. The page owns the view state, so filter changes update the
 * list and the URL without a full reload. Below 48rem the four selects sit
 * behind one Filters button, so the list starts near the top of the screen.
 */
export function LeadFilters({
  sources,
  stages,
  owners,
  value,
  onSearchChange,
  onChange,
}: {
  sources: { value: string; label: string }[];
  stages: { value: string; label: string }[];
  owners: { value: string; label: string }[];
  value: { q: string; source: string; stage: string; owner: string; due: string };
  onSearchChange: (q: string) => void;
  onChange: (patch: Partial<{ source: string; stage: string; owner: string; due: string }>) => void;
}) {
  const [showFilters, setShowFilters] = useState(false);

  return (
    <Card>
      <CardBody className="flex flex-wrap items-end gap-3 p-4">
        <SearchField
          label="Search leads"
          value={value.q}
          onChange={onSearchChange}
          placeholder="Name, phone, email, or company"
          showLabel
          className="min-w-40 flex-1"
        />
        <Button
          variant="secondary"
          size="sm"
          className="md:hidden"
          aria-expanded={showFilters}
          onClick={() => setShowFilters((open) => !open)}
        >
          {showFilters ? "Hide filters" : "Filters"}
        </Button>
        <AddLeadDialog sources={sources} />
        <div className={cn("contents", showFilters ? undefined : "hidden md:contents")}>
          <Select
            label="Source"
            value={value.source}
            options={[{ value: "", label: "Any source" }, ...sources]}
            onChange={(source) => onChange({ source })}
            className="w-40"
          />
          <Select
            label="Stage"
            value={value.stage}
            options={[{ value: "", label: "Any stage" }, ...stages]}
            onChange={(stage) => onChange({ stage })}
            className="w-40"
          />
          <Select
            label="Owner"
            value={value.owner}
            options={[{ value: "", label: "Any owner" }, ...owners]}
            onChange={(owner) => onChange({ owner })}
            className="w-40"
          />
          <Select
            label="Due"
            value={value.due}
            options={[
              { value: "", label: "Any due date" },
              { value: "today", label: "Due today" },
              { value: "overdue", label: "Overdue" },
              { value: "none", label: "No date" },
            ]}
            onChange={(due) => onChange({ due })}
            className="w-40"
          />
        </div>
      </CardBody>
    </Card>
  );
}
