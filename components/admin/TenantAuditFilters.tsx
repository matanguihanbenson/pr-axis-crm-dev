"use client";

import Link from "next/link";
import { DateInput } from "@astryxdesign/core/DateInput";
import type { ISODateString } from "@astryxdesign/core/Calendar";
import { Select } from "@/components/ui/Input";
import { LiveSearchField } from "@/components/shared/LiveSearchField";
import { useFilterUrl } from "@/components/shared/useFilterUrl";

/** Tenant audit filters write to the URL as they change, so there is no Filter button. */
export function TenantAuditFilters({
  tenantId,
  actors,
  initial,
}: {
  tenantId: string;
  actors: { id: string; label: string }[];
  initial: { action: string; actor: string; from: string; to: string };
}) {
  const push = useFilterUrl();

  return (
    <div className="mb-4 flex flex-wrap items-end gap-3">
      <LiveSearchField
        param="action"
        initial={initial.action}
        label="Action"
        placeholder="contact.deleted"
        className="min-w-40 flex-1"
      />
      <Select
        label="Actor"
        value={initial.actor}
        options={[{ value: "", label: "Everyone" }, ...actors.map((actor) => ({ value: actor.id, label: actor.label }))]}
        onChange={(value) => push({ actor: value }, { resetPage: true })}
        className="w-48"
      />
      <DateInput
        label="From"
        value={(initial.from || undefined) as ISODateString | undefined}
        onChange={(value) => push({ from: value ?? null }, { resetPage: true })}
      />
      <DateInput
        label="To"
        value={(initial.to || undefined) as ISODateString | undefined}
        onChange={(value) => push({ to: value ?? null }, { resetPage: true })}
      />
      <Link
        href={`/admin/clients/${tenantId}/audit-log`}
        className="pb-2 text-xs text-muted hover:text-ink"
      >
        Clear
      </Link>
    </div>
  );
}
