"use server";

import { isClientRole } from "@/lib/auth/roles";
import { getClientSession, getEnabledFeatureKeys } from "@/lib/auth/session";
import { searchBusinessRecords } from "@/lib/db/record-search";
import { failAction } from "@/lib/errors/log";
import {
  RECORD_SEARCH_CONFIG_MISSING,
  RECORD_SEARCH_FAILED,
  RECORD_SEARCH_SESSION_ENDED,
  type RecordSearchResponse,
} from "@/lib/record-search";
import { getServerSupabase } from "@/lib/supabase/server";

/**
 * One search request from the client overlay. The business comes from the
 * signed-in session, never from the caller, and the enabled features come from
 * the same tenant so records outside the plan stay hidden.
 */
export async function searchRecordsAction(query: string): Promise<RecordSearchResponse> {
  const session = await getClientSession();
  if (!session.ok || !isClientRole(session.data.role)) {
    return { ok: false, error: RECORD_SEARCH_SESSION_ENDED };
  }
  if (typeof query !== "string") return { ok: false, error: RECORD_SEARCH_FAILED };

  const supabase = await getServerSupabase();
  if (!supabase) return { ok: false, error: RECORD_SEARCH_CONFIG_MISSING };

  const tenantId = session.data.tenant.id;
  const enabledFeatureKeys = await getEnabledFeatureKeys(tenantId);
  const result = await searchBusinessRecords(supabase, tenantId, query, enabledFeatureKeys);
  if (!result.ok) {
    await failAction(result.error, { tenantId, module: "search" });
    return { ok: false, error: RECORD_SEARCH_FAILED };
  }
  return { ok: true, data: result.data };
}
