import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";

/**
 * One invite path for approval, resend and ownership transfer. Supabase Auth
 * sends this mail with the project's own SMTP sender, so its failure is an Auth
 * mail failure, never one of the tenant's Resend sends. The provider's status,
 * code and message are kept so the admin screen names the real cause.
 */
export async function sendLoginInvite(
  admin: SupabaseClient,
  email: string,
): Promise<{ userId: string | null }> {
  const { data, error } = await admin.auth.admin.inviteUserByEmail(email);

  if (error) {
    throw new AppError("CRM_LOGIN_INVITE_FAILED", {
      detail: {
        email,
        providerStatus: error.status ?? null,
        providerCode: error.code ?? null,
        providerError: error.message,
      },
    });
  }

  return { userId: data.user?.id ?? null };
}
