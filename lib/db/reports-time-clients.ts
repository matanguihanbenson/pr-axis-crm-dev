import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  groupClientTime,
  timeByClient,
  type TimeByClientData,
  type TimeByClientEntry,
} from "@/lib/report-time-clients";

export { groupClientTime };
import { query, type Result } from "./result";

type RawEntry = {
  minutes: number | null;
  contact_id: string | null;
  company_id: string | null;
  contact:
    | { id: string; name: string; hourly_rate_cents: number | null }
    | Array<{ id: string; name: string; hourly_rate_cents: number | null }>
    | null;
  company: { id: string; name: string } | { id: string; name: string }[] | null;
};

type ClientRow = { id: string; name: string; hourly_rate_cents: number | null };

function firstOf(
  value: RawEntry["contact"] | RawEntry["company"],
): ClientRow | { id: string; name: string } | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

/**
 * One read of the window's logged entries with their client, for the block
 * that groups them. Running timers have no minutes and stay out.
 */
export async function getTimeByClient(
  supabase: SupabaseClient,
  tenantId: string,
  window: { from: string; to: string },
  options: { hourlyRateCents?: number | null; currency?: string | null } = {},
): Promise<Result<TimeByClientData>> {
  const rows = await query<RawEntry[]>(() =>
    supabase
      .from("time_entries")
      .select(
        "minutes, contact_id, company_id, contact:contacts(id, name, hourly_rate_cents), company:companies(id, name)",
      )
      .eq("tenant_id", tenantId)
      .not("minutes", "is", null)
      .gte("spent_on", window.from)
      .lte("spent_on", window.to),
  );
  if (!rows.ok) return rows;

  const entries: TimeByClientEntry[] = rows.data.map((row) => {
    const contact = firstOf(row.contact);
    const company = firstOf(row.company);
    return {
      minutes: row.minutes ?? 0,
      contactId: row.contact_id,
      contactName: contact?.name ?? null,
      contactRateCents:
        contact && "hourly_rate_cents" in contact ? contact.hourly_rate_cents : null,
      companyId: row.company_id,
      companyName: company?.name ?? null,
    };
  });

  return { ok: true, data: timeByClient(entries, window, options) };
}
