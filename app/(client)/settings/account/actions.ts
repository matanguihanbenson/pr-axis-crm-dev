"use server";

import { revalidatePath } from "next/cache";
import { ACCOUNT_CLOSE_WORDS, lastOwnerLine } from "@/lib/account-close";
import { getClientSession } from "@/lib/auth/session";
import { closeOwnAccount } from "@/lib/db/account-close";
import { AppError } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import { getServerSupabase } from "@/lib/supabase/server";

export type AccountCloseResult = { error: string | null; closedAt: string | null };

export async function closeOwnAccountAction(): Promise<AccountCloseResult> {
  let tenantId: string | undefined;
  try {
    const session = await getClientSession();
    if (!session.ok) throw session.error;
    tenantId = session.data.tenant.id;
    if (session.data.role === "praxis_admin") {
      throw new AppError("CRM_UNAUTHORIZED", { detail: { reason: "Admin account cannot self-close" } });
    }
    const supabase = await getServerSupabase();
    if (!supabase) throw new AppError("CRM_CONFIG_MISSING");

    const result = await closeOwnAccount(supabase);
    if (!result.ok) {
      const line =
        result.error.code === "CRM_LAST_OWNER"
          ? lastOwnerLine(
              String(result.error.detail.businessName ?? "") || session.data.tenant.business_name,
            )
          : ACCOUNT_CLOSE_WORDS.closeFailed;
      await failAction(result.error, { tenantId, module: "account" });
      return { error: line, closedAt: null };
    }

    await supabase.auth.signOut();
    revalidatePath("/", "layout");
    return { error: null, closedAt: result.data.closedAt };
  } catch (cause) {
    if (!(cause instanceof AppError)) throw cause;
    const message = await failAction(cause, { tenantId, module: "account" });
    return { error: message || ACCOUNT_CLOSE_WORDS.closeFailed, closedAt: null };
  }
}
