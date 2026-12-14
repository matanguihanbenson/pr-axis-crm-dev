"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Input";

type Option = { value: string; label: string };

export function ClientsToolbar({
  tab,
  moduleOptions,
  resultCount,
  hasFilters,
  attentionCount,
  attention,
}: {
  tab: "clients" | "offboarded";
  moduleOptions: Array<{ id: string; name: string }>;
  resultCount: number;
  hasFilters: boolean;
  attentionCount: number;
  attention: boolean;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const currentSearch = params.get("q") ?? "";
  const [search, setSearch] = useState(currentSearch);
  const inputRef = useRef<HTMLInputElement>(null);
  const typed = useRef(false);

  function update(name: string, value: string) {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(name, value);
    else next.delete(name);
    next.delete("page");
    router.replace(`/admin/clients?${next.toString()}`, { scroll: false });
  }

  useEffect(() => {
    setSearch(currentSearch);
  }, [currentSearch]);

  useEffect(() => {
    if (!typed.current) {
      typed.current = true;
      return;
    }
    if (search === currentSearch) return;
    const timer = window.setTimeout(() => update("q", search), 300);
    return () => window.clearTimeout(timer);
    // update depends on the current URL, which is already in searchParams.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const typing =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable;
      if (event.key === "/" && !typing) {
        event.preventDefault();
        inputRef.current?.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  const filters: Array<{ name: string; label: string; options: Option[] }> = [];
  if (tab === "clients") {
    filters.push({
      name: "status",
      label: "Status",
      options: [
        { value: "", label: "All" },
        { value: "active", label: "Active" },
        { value: "paused", label: "Paused" },
      ],
    });
  }
  filters.push(
    {
      name: "plan",
      label: "Plan",
      options: [
        { value: "", label: "All" },
        { value: "crm_system", label: "CRM System" },
        { value: "full_automate", label: "Full Automate" },
      ],
    },
    {
      name: "provider",
      label: "Provider",
      options: [
        { value: "", label: "All" },
        { value: "plivo", label: "Plivo" },
        { value: "twilio", label: "Twilio" },
      ],
    },
    {
      name: "health",
      label: "Health",
      options: [
        { value: "", label: "All" },
        { value: "healthy", label: "Healthy" },
        { value: "degraded", label: "Degraded" },
        { value: "down", label: "Down" },
      ],
    },
    {
      name: "a2p",
      label: "A2P",
      options: [
        { value: "", label: "All" },
        { value: "approved", label: "Approved" },
        { value: "pending", label: "Pending" },
        { value: "rejected", label: "Rejected" },
        { value: "not_required", label: "Not required" },
      ],
    },
    {
      name: "module",
      label: "Module",
      options: [
        { value: "", label: "All" },
        ...moduleOptions.map((module) => ({ value: module.id, label: module.name })),
      ],
    },
  );

  function clearFilters() {
    const next = new URLSearchParams();
    if (tab === "offboarded") next.set("tab", "offboarded");
    setSearch("");
    router.replace(`/admin/clients${next.size ? `?${next.toString()}` : ""}`, { scroll: false });
  }

  return (
    <section
      aria-label="Client filters"
      data-client-filters
      className="mb-4 rounded-card border border-hairline bg-surface"
    >
      {/* Search first, because it is the one control every visit uses. */}
      <div className="flex flex-wrap items-end gap-3 p-3">
        <Input
          ref={inputRef}
          label="Search clients"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setSearch("");
              update("q", "");
            }
          }}
          placeholder="Search by business, contact, email, or phone"
          className="w-full min-w-0 sm:flex-1"
        />
        <span className="inline-flex items-center gap-1">
          <Button
            href={`/admin/clients/export?${params.toString()}`}
            variant="secondary"
            size="sm"
          >
            Export ({resultCount})
          </Button>
          <InfoPopover
            title="Export CSV"
            label="Export CSV"
            align="end"
            body="Download the current list as a CSV, with the search and filters applied. The file has one row per client."
          />
        </span>
      </div>

      {/* One labeled field per filter, sized to the grid so nothing competes
          for space with the search or with each other. */}
      <div className="border-t border-hairline p-3">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 xl:grid-cols-6">
          {filters.map((filter) => (
            <Select
              key={filter.name}
              label={filter.label}
              size="sm"
              value={params.get(filter.name) ?? ""}
              options={filter.options}
              onChange={(value) => update(filter.name, value)}
              className="w-full min-w-0"
            />
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <CheckboxInput
            label={`Needs attention (${attentionCount})`}
            size="sm"
            value={attention}
            onChange={(checked) => update("attention", checked ? "1" : "")}
          />
          {hasFilters ? (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              Clear filters
            </Button>
          ) : null}
        </div>
      </div>
    </section>
  );
}
