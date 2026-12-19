import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { listContactNames } from "./contacts";
import type { Result } from "./result";

/** The chip label for a contact filter, or null when the contact is unknown here. */
export async function readContactFilterName(
  supabase: SupabaseClient,
  tenantId: string,
  contactId?: string,
): Promise<Result<string | null>> {
  if (!contactId) return { ok: true, data: null };
  const found = await listContactNames(supabase, tenantId, [contactId]);
  if (!found.ok) return found;
  return { ok: true, data: found.data[0]?.name ?? null };
}
