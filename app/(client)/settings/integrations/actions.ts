"use server";

import { revalidatePath } from "next/cache";
import { getClientSession } from "@/lib/auth/session";
import { saveIntegrationCheck } from "@/lib/db/integration-checks";
import { AppError } from "@/lib/errors";
import { logHealthEvent } from "@/lib/errors/log";
import { countKeyed } from "@/lib/http/request-guard";
import { CONNECTION_CHECK_COPY, type ConnectionId } from "@/lib/integration-checks";
import { runConnectionCheck } from "@/lib/integrations/connection-test";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { platformFromAddress, sendTenantTestEmail, TEST_SEND_COPY } from "@/lib/mail/test-message";
import {
  TEST_EMAIL_COPY,
  TEST_EMAIL_LIMIT,
  testEmailSentLine,
  testEmailTime,
} from "@/lib/mail/test-email";

const CHECKABLE: ReadonlyArray<ConnectionId> = ["email", "telephony", "whatsapp", "payments"];
const CHECK_LIMIT = { attempts: 3, windowMs: 60_000 };

export type ConnectionTestResult =
  | { ok: true; line: string }
  | { ok: false; error: string };

/**
 * One read-only provider call per press. The saved key is never touched, and a
 * failed check is remembered so the badge stops claiming the connection works.
 */
export async function testConnectionAction(
  connection: ConnectionId,
): Promise<ConnectionTestResult> {
  const session = await getClientSession();
  if (!session.ok) return { ok: false, error: CONNECTION_CHECK_COPY.session };
  if (session.data.role !== "client_admin") {
    return { ok: false, error: CONNECTION_CHECK_COPY.notOwner };
  }
  if (!CHECKABLE.includes(connection)) {
    return { ok: false, error: CONNECTION_CHECK_COPY.unsupported };
  }

  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: "The app is not configured. Contact pr-axis." };
  const tenantId = session.data.tenant.id;

  if (!countKeyed(CHECK_LIMIT.attempts, CHECK_LIMIT.windowMs, `connection:${tenantId}`)) {
    return { ok: false, error: CONNECTION_CHECK_COPY.limited };
  }

  const result = await runConnectionCheck(connection);
  if (!result.ok && "unsupported" in result) {
    return { ok: false, error: CONNECTION_CHECK_COPY.unsupported };
  }

  const message = result.ok ? null : result.message;
  try {
    await saveIntegrationCheck(admin, tenantId, connection, { ok: result.ok, message });
  } catch (cause) {
    // A check that cannot be stored still tells the owner the truth now, but the
    // team must hear about it: the badge will keep claiming the old state.
    await logHealthEvent(
      admin,
      new AppError("CRM_INTEGRATION_CHECK_FAILED", {
        detail: { connection, providerMessage: message, storeError: String(cause) },
      }),
      { tenantId, module: "integrations" },
    );
  }
  revalidatePath("/settings/integrations");

  if (result.ok) return { ok: true, line: CONNECTION_CHECK_COPY.works };

  await logHealthEvent(
    admin,
    new AppError("CRM_INTEGRATION_CHECK_FAILED", {
      detail: { connection, providerMessage: message },
    }),
    { tenantId, module: "integrations" },
  );
  return { ok: false, error: CONNECTION_CHECK_COPY.failed(message ?? CONNECTION_CHECK_COPY.failedGeneric) };
}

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
