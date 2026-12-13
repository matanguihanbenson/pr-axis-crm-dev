import { AppError } from "@/lib/errors";
import { logHealthEvent } from "@/lib/errors/log";
import { getAdminSupabase } from "@/lib/supabase/admin";
import type { RequestRefusal } from "@/lib/http/request-guard";

/**
 * Count a guard refusal in the health log. A refusal a caller cannot see must
 * still be a row the owner can find, or a flood of refused requests looks like
 * silence.
 */
export function refusalHealthLogger(options: {
  module?: string | null;
  tenantId?: string | null;
  route: string;
}): (refusal: RequestRefusal) => Promise<void> {
  return async (refusal) => {
    const error = new AppError(refusal.code, {
      detail: {
        stage: "request-guard",
        route: options.route,
        reason: refusal.reason,
      },
      module: options.module ?? null,
    });
    await logHealthEvent(getAdminSupabase(), error, {
      module: options.module ?? null,
      tenantId: options.tenantId ?? null,
    });
  };
}
