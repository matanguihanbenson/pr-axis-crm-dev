import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import {
  buildFirstRunChecklist,
  type FirstRunChecklist,
  type FirstRunChecklistRaw,
} from "@/lib/first-run-checklist";
import { query, type Result } from "./result";

export type { FirstRunChecklist } from "@/lib/first-run-checklist";

/** One tenant-scoped read supplies all four steps and the hidden state. */
export async function getFirstRunChecklist(
  supabase: SupabaseClient,
): Promise<Result<FirstRunChecklist>> {
  const result = await query<FirstRunChecklistRaw>(() =>
    supabase.rpc("dashboard_first_run_summary").single<FirstRunChecklistRaw>(),
  );
  if (!result.ok) return result;
  if (!result.data || typeof result.data !== "object" || Array.isArray(result.data)) {
    return {
      ok: false,
      error: new AppError("CRM_DATA_FAILED", { detail: { stage: "dashboard-first-run" } }),
    };
  }
  return { ok: true, data: buildFirstRunChecklist(result.data) };
}

/** Hides the checklist for every member of the active business. */
export async function hideFirstRunChecklist(
  supabase: SupabaseClient,
): Promise<Result<string>> {
  const result = await query<string | null>(
    () => supabase.rpc("hide_first_run_checklist"),
    "CRM_SETTINGS_SAVE_FAILED",
  );
  if (!result.ok) return result;
  if (!result.data) {
    return { ok: false, error: new AppError("CRM_SETTINGS_SAVE_FAILED") };
  }
  return { ok: true, data: result.data };
}
