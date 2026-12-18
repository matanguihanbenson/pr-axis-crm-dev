"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { SearchField } from "@/components/shared/SearchField";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Input";
import { listCountLine } from "@/lib/list-count";

const AVAILABILITY_OPTIONS = [
  { value: "", label: "All" },
  { value: "offered", label: "Offered" },
  { value: "inactive", label: "No longer offered" },
];

function servicesHref(query: string, availability: string): string {
  const params = new URLSearchParams();
  if (query.trim()) params.set("q", query.trim());
  if (availability) params.set("availability", availability);
  const text = params.toString();
  return text ? `/services?${text}` : "/services";
}

export function ServicesToolbar({
  query,
  availability,
  total,
  allTotal,
}: {
  query: string;
  availability: string;
  total: number;
  allTotal: number;
}) {
  const router = useRouter();
  const [search, setSearch] = useState(query);
  const [status, setStatus] = useState(availability);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  function go(nextSearch: string, nextStatus: string) {
    router.replace(servicesHref(nextSearch, nextStatus), { scroll: false });
  }

  function changeSearch(value: string) {
    setSearch(value);
    if (timer.current) clearTimeout(timer.current);
    if (!value.trim()) {
      timer.current = null;
      go("", status);
      return;
    }
    timer.current = setTimeout(() => {
      timer.current = null;
      go(value, status);
    }, 250);
  }

  function changeStatus(value: string) {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    setStatus(value);
    go(search, value);
  }

  function clearFilters() {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    setSearch("");
    setStatus("");
    go("", "");
  }

  const hasFilters = Boolean(search.trim() || status);

  return (
    <div className="space-y-3 border-b border-hairline p-3">
      <p role="status" aria-live="polite" className="text-sm font-medium tabular-nums text-ink">
        {listCountLine({ shown: total, total: allTotal, one: "service", many: "services" })}
      </p>
      {allTotal > 0 ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
          <SearchField
            label="Search services"
            showLabel
            value={search}
            onChange={changeSearch}
            placeholder="Service name"
            className="min-w-0 sm:min-w-64 sm:flex-1"
          />
          <Select
            label="Availability"
            value={status}
            options={AVAILABILITY_OPTIONS}
            onChange={changeStatus}
            className="min-w-0 sm:w-52"
          />
          {hasFilters ? (
            <Button variant="ghost" size="sm" onClick={clearFilters} className="min-h-11">
              Clear filters
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
