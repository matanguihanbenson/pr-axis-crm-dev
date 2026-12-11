import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { AppError, userMessage } from "@/lib/errors";
import { logHealthEvent } from "@/lib/errors/log";
import type { MailRow } from "@/lib/db/mail";
import {
  findSentMailOutbox,
  latestSentReplyAt,
} from "@/lib/db/mail-outbox";
import { checkAddress } from "./address";
import { prepareReply } from "./reply-service";
import { sendMail } from "./send";
import type { MailProvider } from "./providers/types";

const replySchema = z.object({
  tenantId: z.string().uuid(),
  mailId: z.string().uuid(),
  text: z.string().trim().min(1).max(16_000),
});

export type ReplyActionFailure =
  | "validation"
  | "not_found"
  | "not_forwarded"
  | "config"
  | "reply"
  | "send";

export type ReplyActionResult =
  | { ok: true; outboxId: string; duplicate: boolean }
  | { ok: false; reason: ReplyActionFailure; message: string };

const REFUSED = (): string => userMessage("CRM_MAIL_REPLY_REFUSED");

/**
 * The reply action the UI calls. It reads one forwarded row of this tenant,
 * plans the reply, and sends it through `sendMail`. The one reply per thread per
 * day is read from the sent record, and the same mail id is the retry key, so a
 * second press sends nothing twice.
 */
export async function replyToMail(
  admin: SupabaseClient,
  input: unknown,
  options: { provider?: MailProvider; now?: Date } = {},
): Promise<ReplyActionResult> {
  const parsed = replySchema.safeParse(input);
  const base = parsed.success ? parsed.data : null;
  const tenantId = base?.tenantId ?? null;

  const refuse = async (
    reason: ReplyActionFailure,
    message: string = REFUSED(),
    detail: Record<string, unknown> = {},
  ): Promise<ReplyActionResult> => {
    await logHealthEvent(
      admin,
      new AppError("CRM_MAIL_REPLY_REFUSED", {
        detail: {
          stage: "mail-reply-action",
          reason,
          ...(base ? { mailId: base.mailId } : {}),
          ...detail,
        },
      }),
      { tenantId, module: "mail" },
    );
    return { ok: false, reason, message };
  };

  if (!parsed.success) {
    return refuse("validation", REFUSED(), {
      fields: parsed.error.issues.map((issue) => issue.path.join(".")),
    });
  }

  const mail = await readMail(admin, parsed.data.tenantId, parsed.data.mailId);
  if (!mail.ok) return refuse("not_found", REFUSED(), { read: mail.error.message });
  if (!mail.data) return refuse("not_found");
  if (mail.data.state !== "forwarded") {
    return refuse("not_forwarded", REFUSED(), { state: mail.data.state });
  }

  const messageKey = `reply:${parsed.data.mailId}`;
  const sent = await findSentMailOutbox(admin, parsed.data.tenantId, messageKey);
  if (!sent.ok) return refuse("config", REFUSED(), { read: sent.error.message });
  if (sent.data) {
    return { ok: true, outboxId: sent.data.outboxId, duplicate: true };
  }

  const from = checkAddress(process.env.PLATFORM_EMAIL_FROM?.trim() ?? "");
  if (!from.ok) return refuse("config", REFUSED(), { from: from.reason });

  const business = await readBusinessName(admin, parsed.data.tenantId);
  if (!business.ok) return refuse("config", REFUSED(), { read: business.error.message });

  const last = await latestSentReplyAt(
    admin,
    parsed.data.tenantId,
    mail.data.thread_key,
  );
  if (!last.ok) return refuse("config", REFUSED(), { read: last.error.message });

  const prepared = await prepareReply(admin, {
    row: mail.data,
    from: { address: from.value, name: business.data },
    text: parsed.data.text,
    lastReplyAt: last.data,
    ...(options.now === undefined ? {} : { date: options.now }),
  });
  if (!prepared.ok) return refuse("reply", prepared.message, { reply: prepared.reason });

  const sentMail = await sendMail(
    admin,
    {
      tenantId: parsed.data.tenantId,
      reason: "reply",
      messageKey,
      draft: prepared.draft,
      replyToken: prepared.token,
      threadKey: mail.data.thread_key,
    },
    options.provider ? { provider: options.provider } : {},
  );

  if (!sentMail.ok) return refuse("send", sentMail.message, { send: sentMail.reason });

  return {
    ok: true,
    outboxId: sentMail.outboxId,
    duplicate: sentMail.duplicate,
  };
}

async function readMail(
  admin: SupabaseClient,
  tenantId: string,
  mailId: string,
): Promise<
  { ok: true; data: MailRow | null } | { ok: false; error: AppError }
> {
  try {
    const { data, error } = await admin
      .from("mail_messages")
      .select("*")
      .eq("id", mailId)
      .eq("tenant_id", tenantId)
      .maybeSingle<MailRow>();
    if (error) return { ok: false, error: new AppError("CRM_DATA_FAILED") };
    return { ok: true, data: data ?? null };
  } catch {
    return { ok: false, error: new AppError("CRM_DATA_FAILED") };
  }
}

async function readBusinessName(
  admin: SupabaseClient,
  tenantId: string,
): Promise<{ ok: true; data: string } | { ok: false; error: AppError }> {
  try {
    const { data, error } = await admin
      .from("tenants")
      .select("business_name")
      .eq("id", tenantId)
      .maybeSingle<{ business_name: string }>();
    if (error || !data) return { ok: false, error: new AppError("CRM_DATA_FAILED") };
    return { ok: true, data: data.business_name };
  } catch {
    return { ok: false, error: new AppError("CRM_DATA_FAILED") };
  }
}
