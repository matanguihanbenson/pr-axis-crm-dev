import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  CONTACT_ACTIVITY_LIMIT,
  mapContactQuoteActivity,
  type ContactActivityEvent,
  type ContactQuoteActivityOptions,
} from "@/lib/contact-activity";
import { query, type Result } from "./result";

type RawQuoteActivity = {
  id: string;
  number: string;
  title: string;
  status: string;
  valid_until: string | null;
  answer_source: string | null;
  created_at: string;
  lines: Array<{ quantity: number | string; unit_price_cents: number | string }> | null;
};

/**
 * The newest quotes for one contact, at most the activity limit, in one small
 * tenant-filtered read. The order uses the existing
 * `quotes_tenant_contact_created_idx (tenant_id, contact_id, created_at desc,
 * id desc)` index. Invoice and payment rows come from the existing Money read,
 * never a second invoice query.
 */
export async function getContactQuoteActivity(
  supabase: SupabaseClient,
  tenantId: string,
  contactId: string,
  options: ContactQuoteActivityOptions,
): Promise<Result<ContactActivityEvent[]>> {
  const result = await query<RawQuoteActivity[]>(async () => {
    const { data, error } = await supabase
      .from("quotes")
      .select(
        "id, number, title, status, valid_until, answer_source, created_at, lines:quote_lines(quantity, unit_price_cents)",
      )
      .eq("tenant_id", tenantId)
      .eq("contact_id", contactId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(CONTACT_ACTIVITY_LIMIT + 1)
      .returns<RawQuoteActivity[]>();
    return { data: (data ?? []) as RawQuoteActivity[], error };
  });
  if (!result.ok) return result;
  return { ok: true, data: mapContactQuoteActivity(result.data, options) };
}
