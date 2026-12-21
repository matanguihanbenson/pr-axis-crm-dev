import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  CONTACT_TIME_MAX_PAGE,
  contactTimeLimit,
  mapContactTime,
  type ContactTimeData,
} from "@/lib/contact-time";
import { query, type Result } from "./result";

type RawContactTime = {
  total_minutes?: unknown;
  week_minutes?: unknown;
  has_more?: unknown;
  entries?: unknown;
};

/**
 * One page read for the contact page Time block. The business comes from the
 * session in `time_entries_contact_page`, never from an argument.
 */
export async function getContactTimePage(
  supabase: SupabaseClient,
  options: {
    contactId: string;
    weekStart: string;
    page?: number;
  },
): Promise<Result<ContactTimeData>> {
  const page = Number.isFinite(options.page)
    ? Math.min(CONTACT_TIME_MAX_PAGE, Math.max(1, Math.trunc(options.page as number)))
    : 1;
  const limit = contactTimeLimit(page);
  const result = await query<RawContactTime | null>(async () => {
    const { data, error } = await supabase.rpc("time_entries_contact_page", {
      p_contact: options.contactId,
      p_week_start: options.weekStart,
      p_limit: limit,
      p_offset: 0,
    });
    if (error) return { data: null, error };
    const value = data && typeof data === "object" ? (data as RawContactTime) : null;
    return { data: value, error: null };
  });
  if (!result.ok) return result;
  return { ok: true, data: mapContactTime(result.data, page) };
}
