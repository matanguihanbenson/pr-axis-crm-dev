"use client";

import { useState } from "react";
import { AddLeadDialog } from "@/components/client/AddLeadDialog";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Input";
import { Card, CardBody } from "@/components/ui/Card";
import { LiveSearchField } from "@/components/shared/LiveSearchField";
import { useFilterUrl } from "@/components/shared/useFilterUrl";
import { cn } from "@/lib/utils/cn";

/**
 * The Leads toolbar. The search writes to the URL as the reader types. Below
 * 48rem the four selects sit behind one Filters button, so the list starts near
 * the top of the screen.
 */
export function LeadFilters({
  sources,
  stages,
  owners,
  initial,
}: {
  sources: { value: string; label: string }[];
  stages: { value: string; label: string }[];
  owners: { value: string; label: string }[];
  initial: { q: string; source: string; stage: string; owner: string; due: string };
}) {
  const push = useFilterUrl();
  const [showFilters, setShowFilters] = useState(false);

  return (
    <Card>
      <CardBody className="flex flex-wrap items-end gap-3 p-4">
        <LiveSearchField
          param="q"
          initial={initial.q}
          label="Search leads"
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
            value={initial.source}
            options={[{ value: "", label: "Any source" }, ...sources]}
            onChange={(value) => push({ source: value }, { resetPage: true })}
            className="w-40"
          />
          <Select
            label="Stage"
            value={initial.stage}
            options={[{ value: "", label: "Any stage" }, ...stages]}
            onChange={(value) => push({ stage: value }, { resetPage: true })}
            className="w-40"
          />
          <Select
            label="Owner"
            value={initial.owner}
            options={[{ value: "", label: "Any owner" }, ...owners]}
            onChange={(value) => push({ owner: value }, { resetPage: true })}
            className="w-40"
          />
          <Select
            label="Due"
            value={initial.due}
            options={[
              { value: "", label: "Any due date" },
              { value: "today", label: "Due today" },
              { value: "overdue", label: "Overdue" },
              { value: "none", label: "No date" },
            ]}
            onChange={(value) => push({ due: value }, { resetPage: true })}
            className="w-40"
          />
        </div>
      </CardBody>
    </Card>
  );
}
