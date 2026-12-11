import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createTestMessage, markMessageResult } from "@/lib/db/messages";
import { userMessage } from "@/lib/errors";
import { sendMail, type MailSendReason } from "./send";
import type { MailProvider } from "./providers/types";

/** The owner's words for the three ways a test can stop. */
export const TEST_SEND_COPY = {
  cap: "Wait a moment, then try again.",
  paused: userMessage("CRM_MAIL_PAUSED"),
  failed: userMessage("CRM_MAIL_SEND_FAILED"),
} as const;

export type TestSendFailure = "cap" | "paused" | "failed";

export type TestSendResult =
  | { ok: true }
  | { ok: false; reason: TestSendFailure; message: string };

/** The one check for the field, so the screen and the action say the same. */
export function testEmailFieldError(value: string): string | null {
  const email = value.trim();
  if (!email) return "Add an email address for the test.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return "Add a full email address, like name@example.com.";
  }
  return null;
}

export function testMessageBody(businessName: string): string {
  return `This is a test message from pr-axis for ${businessName}. Your messaging is working.`;
}

export function testMessageSubject(businessName: string): string {
  return `Test message for ${businessName}`;
}

/**
 * One test email for one tenant. It writes the test row first, so a failure
 * leaves a failed row and the setup step stays undone. The row carries the
 * test flag, so the inbox and the reports never read it as a real message.
 */
export async function sendTenantTestEmail(
  admin: SupabaseClient,
  input: {
    tenantId: string;
    businessName: string;
    from: string;
    to: string;
    provider?: MailProvider;
  },
): Promise<TestSendResult> {
  const body = testMessageBody(input.businessName);
  const subject = testMessageSubject(input.businessName);

  const created = await createTestMessage(admin, input.tenantId, {
    channel: "email",
    body,
    subject,
  });
  if (!created.ok) return { ok: false, reason: "failed", message: TEST_SEND_COPY.failed };

  const sent = await sendMail(
    admin,
    {
      tenantId: input.tenantId,
      reason: "test" as MailSendReason,
      messageKey: `test:${input.tenantId}:${crypto.randomUUID()}`,
      draft: {
        from: { address: input.from, name: input.businessName },
        to: [input.to.trim()],
        subject,
        text: body,
      },
    },
    input.provider ? { provider: input.provider } : {},
  );

  if (!sent.ok) {
    await markMessageResult(admin, created.data.id, {
      status: "failed",
      providerError: sent.message,
    });
    if (sent.reason === "paused") {
      return { ok: false, reason: "paused", message: TEST_SEND_COPY.paused };
    }
    if (sent.reason === "cap") {
      return { ok: false, reason: "cap", message: TEST_SEND_COPY.cap };
    }
    return { ok: false, reason: "failed", message: TEST_SEND_COPY.failed };
  }

  await markMessageResult(admin, created.data.id, {
    status: "sent",
    providerMessageId: sent.providerMessageId,
  });
  return { ok: true };
}

/** The env holds either an address or a display name and an address. */
export function platformFromAddress(): string | null {
  const raw = process.env.PLATFORM_EMAIL_FROM?.trim();
  if (!raw) return null;
  const angled = raw.match(/<([^>]+)>/);
  const address = (angled?.[1] ?? raw).trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address) ? address : null;
}
