import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildContactsStripSummary,
  contactQuietCutoff,
  contactStripWindow,
  type ContactsStripRaw,
  type ContactsStripSummary,
} from "@/lib/contacts-list";
import { AppError } from "@/lib/errors";
import { query, type Result } from "./result";

/** One grouped read for the Contacts strip, held to one business. */
export async function getContactsStripSummary(
  supabase: SupabaseClient,
  tenantId: string,
  options: { today: string; timeZone: string },
): Promise<Result<ContactsStripSummary>> {
  const window = contactStripWindow(options.today, options.timeZone);
  const result = await query<ContactsStripRaw>(() =>
    supabase
      .rpc("contacts_strip_summary", {
        p_tenant: tenantId,
        p_start: window.startIso,
        p_end: window.endIso,
        p_previous_start: window.previousStartIso,
        p_previous_end: window.previousEndIso,
      })
      .single<ContactsStripRaw>(),
  );
  if (!result.ok) return result;
  if (!result.data || typeof result.data !== "object") {
    return { ok: false, error: new AppError("CRM_DATA_FAILED", { detail: { stage: "contacts-strip-summary" } }) };
  }
  const quiet = await query<Array<{ id: string }>>(() =>
    supabase
      .from("contacts")
      .select("id")
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .is("archived_at", null)
      .or(`last_activity_at.is.null,last_activity_at.lt.${contactQuietCutoff(options.today)}T00:00:00Z`)
      .limit(1000),
  );
  if (!quiet.ok) return quiet;
  return { ok: true, data: buildContactsStripSummary(result.data, quiet.data.length) };
}
