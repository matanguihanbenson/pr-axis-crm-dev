import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError, userMessage } from "@/lib/errors";
import { logHealthEvent } from "@/lib/errors/log";
import { findVerifiedSender } from "@/lib/db/mail-senders";
import { mintReplyToken } from "@/lib/db/mail-tokens";
import type { OutboundDraft } from "./outbound";
import { planReply, replyDomain, type ReplyFailure, type ReplyInput } from "./reply";

export type PreparedReply =
  | { ok: true; draft: OutboundDraft; token: string }
  | {
      ok: false;
      reason: ReplyFailure | "no_verified_sender" | "config" | "store";
      message: string;
    };

/**
 * The only reply planner. It reads the stored verified sender and mints the
 * token. It builds no bytes: `sendMail` does that once, after the cap.
 */
export async function prepareReply(
  admin: SupabaseClient,
  input: Omit<ReplyInput, "verified">,
): Promise<PreparedReply> {
  const refused = async (
    reason: ReplyFailure | "no_verified_sender" | "config" | "store",
  ): Promise<PreparedReply> => {
    await logHealthEvent(
      admin,
      new AppError("CRM_MAIL_REPLY_REFUSED", {
        detail: { stage: "mail-reply", reason, threadKey: input.row.thread_key },
      }),
      { tenantId: input.row.tenant_id ?? null, module: "mail" },
    );
    return { ok: false, reason, message: userMessage("CRM_MAIL_REPLY_REFUSED") };
  };

  const tenantId = input.row.tenant_id;
  if (!tenantId) return refused("no_verified_sender");

  const verified = await findVerifiedSender(admin, tenantId, input.row.thread_key);
  if (!verified.ok) return refused("store");
  if (!verified.data) return refused("no_verified_sender");
  if (!replyDomain()) return refused("config");
  const sender = verified.data;

  const planned = planReply({ ...input, verified: sender });
  if (!planned.ok) return refused(planned.reason);

  const token = await mintReplyToken(admin, tenantId, sender.threadKey);
  if (!token.ok) return refused("store");

  return { ok: true, draft: planned.draft, token: token.data };
}
