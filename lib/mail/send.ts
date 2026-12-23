import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError, userMessage, type ErrorCode } from "@/lib/errors";
import { logHealthEvent } from "@/lib/errors/log";
import {
  claimMailOutbox,
  completeMailOutbox,
  failMailOutbox,
} from "@/lib/db/mail-outbox";
import { checkReplyToken, isReplyTokenFormat } from "@/lib/db/mail-tokens";
import { releaseMailSend, reserveMailSend } from "./limits";
import { applyEmailIdentity, type TenantEmailIdentity } from "./identity";
import { buildOutboundMessage, type OutboundDraft } from "./outbound";
import { replyAddressFor, replyDomain, tenantReplyAddress } from "./reply";
import { resolveMailProvider } from "./providers";
import type { MailProvider, ProviderResult } from "./providers/types";

export type MailSendReason = "forward" | "reply" | "test" | "automation";

export type MailIntent = {
  tenantId: string;
  reason: MailSendReason;
  /** The workflow this send belongs to, when known, for its own switch. */
  workflowId?: string | null;
  /** The retry key. The same key calls the provider once. */
  messageKey: string;
  draft: OutboundDraft;
  /** A reply names the token it will put in Reply-To. */
  replyToken?: string;
  /** The thread a reply belongs to, for the one-a-day reply cap. */
  threadKey?: string;
};

export type SendFailureReason =
  | "cap"
  | "paused"
  | "token"
  | "config"
  | "build"
  | "in_flight"
  | "provider"
  | "store";

export type SendMailResult =
  | {
      ok: true;
      outboxId: string;
      providerMessageId: string | null;
      duplicate: boolean;
    }
  | { ok: false; reason: SendFailureReason; message: string };

const SEND_FAILED = (): string => userMessage("CRM_MAIL_SEND_FAILED");

const TOKEN_CODES: Record<string, ErrorCode> = {
  used: "CRM_MAIL_QUARANTINE_TOKEN_USED",
  expired: "CRM_MAIL_QUARANTINE_TOKEN_EXPIRED",
  unknown: "CRM_MAIL_QUARANTINE_TOKEN_UNKNOWN",
};

function failed(reason: SendFailureReason, message: string): SendMailResult {
  return { ok: false, reason, message };
}

/**
 * The only way a message leaves the app. It reserves the send, builds the
 * bytes once, claims one outbox row, calls one provider and records the
 * outcome. A provider failure gives the reservation back, so a message that
 * never left spends no cap and no cost.
 */
export async function sendMail(
  admin: SupabaseClient,
  intent: MailIntent,
  options: { provider?: MailProvider } = {},
): Promise<SendMailResult> {
  const messageKey = intent.messageKey.trim();
  if (messageKey === "") {
    return failed("config", SEND_FAILED());
  }

  const reservation = await reserveMailSend(
    admin,
    intent.tenantId,
    undefined,
    intent.workflowId ?? null,
  );
  if (!reservation.allowed) {
    const paused =
      reservation.reason === "paused_tenant" ||
      reservation.reason === "paused_global" ||
      reservation.reason === "paused_workflow";
    return failed(paused ? "paused" : "cap", reservation.message);
  }

  const ledgerId = reservation.ledgerId;
  const release = async () => {
    const released = await releaseMailSend(admin, ledgerId);
    if (!released.ok) {
      await logHealthEvent(
        admin,
        new AppError("CRM_MAIL_LIMIT_FAILED", {
          detail: { stage: "mail-send-release", ledgerId, thrown: released.error.message },
        }),
        { tenantId: intent.tenantId, module: "mail" },
      );
    }
  };

  let replyTo: string | undefined;
  if (intent.reason === "reply") {
    if (!intent.replyToken) {
      await release();
      return failed("config", userMessage("CRM_MAIL_REPLY_REFUSED"));
    }
    if (!isReplyTokenFormat(intent.replyToken)) {
      await release();
      await logHealthEvent(
        admin,
        new AppError("CRM_MAIL_QUARANTINE_TOKEN_INVALID", {
          detail: { stage: "mail-send-token", messageKey },
        }),
        { tenantId: intent.tenantId, module: "mail" },
      );
      return failed("token", userMessage("CRM_MAIL_QUARANTINE_TOKEN_INVALID"));
    }

    const state = await checkReplyToken(admin, intent.replyToken, intent.tenantId);
    if (!state.ok) {
      await release();
      return failed("store", SEND_FAILED());
    }
    if (state.data !== "ok") {
      const code = TOKEN_CODES[state.data] ?? "CRM_MAIL_QUARANTINE_TOKEN_UNKNOWN";
      await release();
      await logHealthEvent(
        admin,
        new AppError(code, { detail: { stage: "mail-send-token", messageKey } }),
        { tenantId: intent.tenantId, module: "mail" },
      );
      return failed("token", userMessage(code));
    }

    const address = replyAddressFor(intent.replyToken);
    if (!address) {
      await release();
      return failed("config", userMessage("CRM_MAIL_REPLY_REFUSED"));
    }
    replyTo = address;
  } else if (intent.replyToken) {
    await release();
    return failed("config", userMessage("CRM_MAIL_REPLY_REFUSED"));
  }

  // One read gives the display name, the reply-to and the signature for the
  // mail. The saved reply-to wins over the business inbound address; the
  // token reply-to of a staff reply is never replaced.
  const tenantResult = await admin
    .from("tenants")
    .select("slug, business_name, email_sender_name, email_signature, email_reply_to")
    .eq("id", intent.tenantId)
    .maybeSingle<
      TenantEmailIdentity & { slug: string; email_reply_to: string | null }
    >();
  const tenant = tenantResult.data;
  if (intent.reason !== "reply") {
    if (tenant?.email_reply_to) {
      replyTo = tenant.email_reply_to;
    } else if (intent.reason !== "forward" && tenant?.slug && replyDomain()) {
      const address = tenantReplyAddress(tenant.slug);
      if (address) replyTo = address;
    }
  }

  const draft = applyEmailIdentity(intent.draft, tenant ?? null, {
    signature: intent.reason !== "reply" && intent.reason !== "forward",
  });

  const built = buildOutboundMessage({
    ...draft,
    ...(replyTo === undefined ? {} : { replyTo }),
  });
  if (!built.ok) {
    await release();
    await logHealthEvent(
      admin,
      new AppError("CRM_MAIL_SEND_FAILED", {
        detail: {
          stage: "mail-send-build",
          messageKey,
          reason: built.reason,
        },
      }),
      { tenantId: intent.tenantId, module: "mail" },
    );
    return failed("build", SEND_FAILED());
  }

  const claimed = await claimMailOutbox(admin, {
    tenantId: intent.tenantId,
    messageKey,
    reason: intent.reason,
    threadKey: intent.threadKey ?? null,
  });
  if (!claimed.ok) {
    await release();
    return failed("store", SEND_FAILED());
  }

  if (claimed.data.state === "sent") {
    await release();
    return {
      ok: true,
      outboxId: claimed.data.outboxId ?? "",
      providerMessageId: claimed.data.providerMessageId,
      duplicate: true,
    };
  }

  if (claimed.data.state === "in_flight" || !claimed.data.outboxId) {
    await release();
    return failed("in_flight", SEND_FAILED());
  }

  const outboxId = claimed.data.outboxId;

  let provider = options.provider;
  if (!provider) {
    const resolved = await resolveMailProvider();
    if (!resolved.ok) {
      await failMailOutbox(admin, {
        tenantId: intent.tenantId,
        outboxId,
        provider: "resend",
        error: "no_key",
      });
      await release();
      await logHealthEvent(
        admin,
        new AppError("CRM_RESEND_NOT_CONFIGURED", {
          detail: { stage: "mail-send-provider", messageKey },
        }),
        { tenantId: intent.tenantId, module: "mail" },
      );
      return failed("provider", SEND_FAILED());
    }
    provider = resolved.provider;
  }

  let result: ProviderResult;
  try {
    result = await provider.send(built.message);
  } catch (cause) {
    result = {
      ok: false,
      reason: cause instanceof Error ? "threw" : "threw_unknown",
    };
  }

  if (!result.ok) {
    await failMailOutbox(admin, {
      tenantId: intent.tenantId,
      outboxId,
      provider: provider.name,
      error: `${result.reason}${result.status ? ` (${result.status})` : ""}`,
    });
    await release();
    await logHealthEvent(
      admin,
      new AppError("CRM_MAIL_SEND_FAILED", {
        detail: {
          stage: "mail-send",
          provider: provider.name,
          reason: result.reason,
          status: result.status ?? null,
          messageKey,
        },
      }),
      { tenantId: intent.tenantId, module: "mail" },
    );
    return failed("provider", SEND_FAILED());
  }

  const completed = await completeMailOutbox(admin, {
    tenantId: intent.tenantId,
    outboxId,
    provider: provider.name,
    providerMessageId: result.providerMessageId,
  });
  if (!completed.ok) {
    await logHealthEvent(
      admin,
      new AppError("CRM_MAIL_SEND_FAILED", {
        detail: {
          stage: "mail-send-record",
          provider: provider.name,
          providerMessageId: result.providerMessageId,
          messageKey,
        },
      }),
      { tenantId: intent.tenantId, module: "mail" },
    );
  }

  return {
    ok: true,
    outboxId,
    providerMessageId: result.providerMessageId,
    duplicate: false,
  };
}
