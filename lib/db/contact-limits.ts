import type { SupabaseClient } from "@supabase/supabase-js";
import { checkLimit } from "@/lib/limits";
import { readPlanLimitState } from "./limits";
import { query, type Result } from "./result";

/**
 * The one place contact restore asks the plan limits engine.
 *
 * The engine in `lib/limits.ts` owns the ceiling, the plan labels and the plain
 * refusal sentence.
 * Archived contacts are removed from the used count before the engine checks
 * the restore, because an archived contact no longer counts toward the ceiling.
 */
export async function contactCeilingRefusal(
  supabase: SupabaseClient,
  tenantId: string,
  restoring = 1,
): Promise<string | null> {
  const state = await readPlanLimitState(supabase, tenantId);
  if (!state.ok) {
    return "The plan limit could not be checked. Nothing was added. Try again.";
  }

  const archived = await query<number>(async () => {
    const { count, error } = await supabase
      .from("contacts")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .not("archived_at", "is", null);
    return { data: count, error };
  });
  if (!archived.ok) {
    return "The plan limit could not be checked. Nothing was added. Try again.";
  }

  const effectiveState = {
    ...state.data,
    usage: {
      ...state.data.usage,
      contacts: Math.max(0, state.data.usage.contacts - archived.data),
    },
  };
  const checked = checkLimit(effectiveState, "contacts", { add: Math.max(1, restoring) });
  return checked.allowed ? null : checked.refusal;
}
