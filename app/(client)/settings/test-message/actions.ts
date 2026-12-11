"use server";

import { revalidatePath } from "next/cache";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { getSystemSetting } from "@/lib/db/systemSettings";
import { getAdminSupabase } from "@/lib/supabase/admin";
import {
  platformFromAddress,
  sendTenantTestEmail,
  testEmailFieldError,
  TEST_SEND_COPY,
} from "@/lib/mail/test-message";

export type TestMessageResult = {
  ok: boolean;
  error?: string;
  field?: string;
  paused?: boolean;
};

/** One test email to the address the client typed. Never to a list. */
export async function sendTestMessageAction(input: { to: string }): Promise<TestMessageResult> {
  const session = await getClientSession();
  if (!session.ok) return { ok: false, error: "Your session ended. Sign in and try again." };
  if (!can(session.data.role, "contacts.write")) {
    return { ok: false, error: "You do not have permission to send a test message." };
  }

  const field = testEmailFieldError(input.to);
  if (field) return { ok: false, field, error: field };

  const { tenant } = session.data;
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: "The app is not configured. Contact pr-axis." };

  const globalPaused = (await getSystemSetting("mail_global_paused")) === "true";
  if (tenant.workflows_paused || globalPaused) {
    return { ok: false, paused: true, error: TEST_SEND_COPY.paused };
  }

  const from = platformFromAddress();
  if (!from) {
    return {
      ok: false,
      error: "Test email is not set up yet. Ask pr-axis to add the sender address.",
    };
  }

  const result = await sendTenantTestEmail(admin, {
    tenantId: tenant.id,
    businessName: tenant.business_name,
    from,
    to: input.to,
  });
  if (!result.ok) {
    if (result.reason === "paused") return { ok: false, paused: true, error: result.message };
    return { ok: false, error: result.message };
  }

  revalidatePath("/settings/test-message");
  revalidatePath("/settings");
  revalidatePath("/dashboard");
  return { ok: true };
}
