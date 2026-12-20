"use server";

import { revalidatePath } from "next/cache";
import { getClientSession } from "@/lib/auth/session";
import { countKeyed } from "@/lib/http/request-guard";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { platformFromAddress, sendTenantTestEmail, TEST_SEND_COPY } from "@/lib/mail/test-message";
import {
  TEST_EMAIL_COPY,
  TEST_EMAIL_LIMIT,
  testEmailSentLine,
  testEmailTime,
} from "@/lib/mail/test-email";

export type TestEmailResult =
  | { ok: true; line: string }
  | { ok: false; error: string };

/**
 * One plain email to the signed-in owner. The action takes no address, so a
 * caller cannot point it at someone else. The provider must accept the send
 * before the page reports it.
 */
export async function sendTestEmailAction(): Promise<TestEmailResult> {
  const session = await getClientSession();
  if (!session.ok) return { ok: false, error: "Your session ended. Sign in and try again." };
  if (session.data.role !== "client_admin") {
    return { ok: false, error: "Only the owner can send a test email." };
  }

  const { tenant, email } = session.data;
  if (!email) return { ok: false, error: TEST_EMAIL_COPY.noAddress };

  const key = `${tenant.id}:${session.data.userId}`;
  if (!countKeyed(TEST_EMAIL_LIMIT.sends, TEST_EMAIL_LIMIT.windowMs, key)) {
    return { ok: false, error: TEST_EMAIL_COPY.limited };
  }

  const from = platformFromAddress();
  if (!from) return { ok: false, error: TEST_EMAIL_COPY.notSetUp };

  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: "The app is not configured. Contact pr-axis." };

  const result = await sendTenantTestEmail(admin, {
    tenantId: tenant.id,
    businessName: tenant.business_name,
    from,
    to: email,
  });
  if (!result.ok) {
    return {
      ok: false,
      error: result.reason === "paused" ? TEST_SEND_COPY.paused : TEST_EMAIL_COPY.refused,
    };
  }

  revalidatePath("/settings/integrations");
  return {
    ok: true,
    line: testEmailSentLine(email, testEmailTime(new Date(), tenant.timezone ?? "Asia/Manila")),
  };
}
