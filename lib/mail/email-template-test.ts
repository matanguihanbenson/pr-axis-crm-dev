import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { sendMail, type MailSendReason, type SendFailureReason } from "./send";
import type { MailProvider } from "./providers/types";
import { TEST_SEND_COPY } from "./test-message";

export type EmailTemplateTestResult =
  | { ok: true }
  | { ok: false; reason: SendFailureReason; message: string };

const FAILURE_COPY: Record<SendFailureReason, string> = {
  cap: TEST_SEND_COPY.cap,
  paused: TEST_SEND_COPY.paused,
  token: "The test email did not send because the reply address could not be checked.",
  config:
    "The test email did not send because the sender address is not set up. Ask pr-axis to add it.",
  build:
    "The test email did not send because its content could not be prepared. Check the template and try again.",
  in_flight:
    "The test email did not send because another copy is still sending. Wait a moment and try again.",
  provider:
    "The test email did not send because the mail service refused it. Try again, or ask pr-axis to check the mail connection.",
  store:
    "The test email did not send because it could not be recorded. Try again in a minute.",
};

/**
 * One test email for one saved template. It uses the shared send path, so the
 * cap, pause, outbox and provider rules are the same as every other mail.
 */
export async function sendEmailTemplateTest(
  admin: SupabaseClient,
  input: {
    tenantId: string;
    businessName: string;
    from: string;
    to: string;
    subject: string;
    text: string;
    html: string;
    provider?: MailProvider;
  },
): Promise<EmailTemplateTestResult> {
  const sent = await sendMail(
    admin,
    {
      tenantId: input.tenantId,
      reason: "test" as MailSendReason,
      messageKey: `email-template-test:${input.tenantId}:${crypto.randomUUID()}`,
      draft: {
        from: { address: input.from, name: input.businessName },
        to: [input.to],
        subject: input.subject,
        text: input.text,
        html: input.html,
      },
    },
    input.provider ? { provider: input.provider } : {},
  );

  if (sent.ok) return { ok: true };
  return { ok: false, reason: sent.reason, message: FAILURE_COPY[sent.reason] };
}
