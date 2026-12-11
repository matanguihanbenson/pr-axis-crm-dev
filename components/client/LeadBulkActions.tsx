"use client";

import { useSelection } from "@/components/shared/DataTableSelection";
import { LeadActions, type LeadActionTarget } from "@/components/client/LeadActions";

/** The bar that acts on the rows selected on the Leads table. */
export function LeadBulkActions({ leads }: { leads: LeadActionTarget[] }) {
  const { selected, clear } = useSelection();
  const chosen = leads.filter((lead) => selected.has(lead.id));
  if (chosen.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-card border border-hairline bg-surface px-4 py-3">
      <p className="text-sm text-ink">
        {chosen.length} {chosen.length === 1 ? "lead" : "leads"} selected
      </p>
      <LeadActions leads={chosen} onDone={clear} />
      <button
        type="button"
        className="ml-auto min-h-11 text-xs text-accent hover:underline"
        onClick={clear}
      >
        Clear selection
      </button>
    </div>
  );
}
