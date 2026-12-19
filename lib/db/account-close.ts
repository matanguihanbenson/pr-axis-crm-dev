import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import { lastOwnerBusiness, lastOwnerLine } from "@/lib/account-close";
import { query, type Result } from "./result";

const ACCOUNT_CODES = [
  "CRM_LAST_OWNER",
  "CRM_ACCOUNT_RESTORE_EXPIRED",
  "CRM_ACCOUNT_NOT_CLOSED",
  "CRM_USER_NOT_FOUND",
  "CRM_UNAUTHORIZED",
  "CRM_VALIDATION_FAILED",
] as const;

function accountError(error: AppError): AppError {
  const thrown = String(error.detail.thrown ?? "");
  const code = ACCOUNT_CODES.find((entry) => thrown.includes(entry));
  if (!code) return error;
  if (code === "CRM_LAST_OWNER") {
    const businessName = lastOwnerBusiness(error.detail);
    return new AppError(code, {
      detail: {
        ...error.detail,
        businessName,
        line: lastOwnerLine(businessName),
      },
      cause: error,
    });
  }
  return new AppError(code, { detail: error.detail, cause: error });
}

export type ClosedOwnAccount = {
  closedAt: string;
  businesses: number;
  alreadyClosed: boolean;
};

type CloseJson = {
  closed_at: string;
  businesses: number;
  already_closed?: boolean;
};

/** Closes the signed-in client user's own account across every business. */
export async function closeOwnAccount(
  supabase: SupabaseClient,
): Promise<Result<ClosedOwnAccount>> {
  const result = await query<CloseJson>(() => supabase.rpc("account_close_self"));
  if (!result.ok) return { ok: false, error: accountError(result.error) };
  return {
    ok: true,
    data: {
      closedAt: result.data.closed_at,
      businesses: Number(result.data.businesses ?? 0),
      alreadyClosed: result.data.already_closed === true,
    },
  };
}

export type RestoredAccount = {
  restoredAt: string;
  userId: string;
  closedAt: string;
};

type RestoreJson = {
  restored_at: string;
  user_id: string;
  closed_at: string;
};

/** Support restore within 30 days, using the service role after the admin check. */
export async function restoreClosedAccount(
  admin: SupabaseClient,
  userId: string,
): Promise<Result<RestoredAccount>> {
  const result = await query<RestoreJson>(() =>
    admin.rpc("account_restore_closed", { p_user_id: userId }),
  );
  if (!result.ok) return { ok: false, error: accountError(result.error) };
  return {
    ok: true,
    data: {
      restoredAt: result.data.restored_at,
      userId: result.data.user_id,
      closedAt: result.data.closed_at,
    },
  };
}
