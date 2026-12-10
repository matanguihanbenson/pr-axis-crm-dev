import "server-only";

import { getAdminSupabase } from "@/lib/supabase/admin";
import { pageReference, type AppError } from ".";
import type { PageFailure } from "./copy";
import { logHealthEvent } from "./log";

export type { PageFailure } from "./copy";

/**
 * Writes one health event for a page failure and answers with what the page may
 * claim. A null reference means no row was written, so the page must not say
 * the error was logged.
 */
export async function logPageFailure(
  error: AppError,
  context: { tenantId?: string | null; module?: string | null } = {},
): Promise<PageFailure> {
  const id = await logHealthEvent(getAdminSupabase(), error, context);
  return id ? { reference: pageReference(id), logged: true } : { reference: null, logged: false };
}
