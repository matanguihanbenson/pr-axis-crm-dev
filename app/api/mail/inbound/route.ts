import { NextResponse } from "next/server";
import { z } from "zod";
import {
  findMailByProviderId,
  findTenantByMailCode,
  findTenantById,
  recordInboundMail,
  senderIsContact,
  setMailForwardState,
  newMailFailure,
  type MailRow,
} from "@/lib/db/mail";
import { findVerifiedSender, recordVerifiedSender } from "@/lib/db/mail-senders";
import { consumeReplyToken, releaseReplyToken } from "@/lib/db/mail-tokens";
import { AppError } from "@/lib/errors";
import { logHealthEvent } from "@/lib/errors/log";
import { guardRequest } from "@/lib/http/request-guard";
import { refusalHealthLogger } from "@/lib/http/refusal-log";
import { replyTokenFromAddress, tenantCodeFromAddress } from "@/lib/mail/address";
import { deliverForward } from "@/lib/mail/forward-delivery";
import { reserveInboundMail } from "@/lib/mail/inbound-limits";
import {
  decideMailState,
  isAutoSubmitted,
  mailAuthVerdict,
} from "@/lib/mail/checks";
import { getAdminSupabase } from "@/lib/supabase/admin";

/**
 * T-100, T-107. The mail provider posts one message here. The body is read
 * through the shared guard, the tenant comes from the address code or from a
 * reply token, and every outcome is a stored row plus a health event. A
 * provider never receives a 500.
 */
const refusalLog = refusalHealthLogger({ module: "mail", route: "/api/mail/inbound" });

const mailCheckSchema = z
  .object({
    spf: z.string().max(50).optional(),
    dkim: z.string().max(50).optional(),
    dmarc: z.string().max(50).optional(),
  })
  .default({});

const inboundMailSchema = z.object({
  to: z.string().trim().min(3).max(320),
  from: z.string().trim().min(3).max(320),
  subject: z.string().max(500).default(""),
  text: z.string().max(16000).default(""),
  providerMessageId: z.string().trim().min(1).max(200),
  mailCheck: mailCheckSchema,
  autoSubmitted: z.string().max(200).optional(),
  threadKey: z.string().max(200).optional(),
  receivedAt: z.string().datetime().optional(),
});

type InboundMail = z.infer<typeof inboundMailSchema>;
type Admin = NonNullable<ReturnType<typeof getAdminSupabase>>;

function failureStatus(): NextResponse {
  return NextResponse.json(
    { ok: false, code: "CRM_MAIL_FAILED", message: "That mail was not stored." },
    { status: 503 },
  );
}

/**
 * The forward of a stored row, and the state that tells the truth about it. A
 * failed send leaves `forward_failed`, so the provider retry delivers again,
 * and the same message key still stops a second send once one has worked.
 */
async function deliverStoredForward(
  admin: Admin,
  row: MailRow,
): Promise<"sent" | "failed" | null> {
  if (!row.tenant_id) return null;
  if (row.state !== "forwarded" && row.state !== "forward_failed") return null;

  const sent = await deliverForward(admin, { tenantId: row.tenant_id, row });
  const marked = await setMailForwardState(admin, {
    tenantId: row.tenant_id,
    id: row.id,
    failed: !sent.ok,
  });
  if (!marked.ok) {
    await logHealthEvent(admin, newMailFailure("forward_state_failed", marked.error.message), {
      tenantId: row.tenant_id,
      module: "mail",
    });
  }
  return sent.ok ? "sent" : "failed";
}

/** A stored mail that did not forward is not a success, so the provider retries. */
function forwardFailed(): NextResponse {
  return NextResponse.json(
    {
      ok: false,
      code: "CRM_MAIL_SEND_FAILED",
      message: "That mail was stored but not forwarded. Send it again.",
      state: "forward_failed",
      delivery: "failed",
    },
    { status: 503 },
  );
}

/**
 * A token we did not mint, or one already used, is a refusal row with its
 * reason. It is never forwarded and it writes no contact.
 */
async function storeReplyRefusal(
  admin: Admin,
  mail: InboundMail,
  input: { reason: string; tenantId: string | null; threadKey: string },
): Promise<NextResponse> {
  const error = new AppError("CRM_MAIL_REPLY_REFUSED", {
    detail: {
      stage: "mail-inbound",
      reason: input.reason,
      providerMessageId: mail.providerMessageId,
    },
    module: "mail",
  });
  await logHealthEvent(admin, error, { tenantId: input.tenantId, module: "mail" });

  const stored = await recordInboundMail(admin, {
    tenantId: input.tenantId,
    tenantCode: "reply",
    address: mail.to,
    sender: mail.from,
    subject: mail.subject,
    bodyText: mail.text,
    threadKey: input.threadKey,
    providerMessageId: mail.providerMessageId,
    mailCheck: mail.mailCheck,
    state: "refused",
    refusalReason: input.reason,
    receivedAt: mail.receivedAt,
  });
  if (!stored.ok) return failureStatus();

  return NextResponse.json({
    ok: true,
    state: "refused",
    duplicate: stored.data.duplicate,
  });
}

export async function POST(request: Request) {
  const guarded = await guardRequest(request, {
    maxBytes: 16 * 1024,
    timeoutMs: 10_000,
    secret: {
      header: "x-mail-key",
      expected: () => Promise.resolve(process.env.MAIL_INBOUND_KEY ?? null),
    },
    onRefuse: refusalLog,
  });
  if (!guarded.ok) {
    return NextResponse.json(
      { ok: false, code: guarded.refusal.code, message: guarded.refusal.message },
      { status: guarded.refusal.status },
    );
  }

  const admin = getAdminSupabase();
  if (!admin) return failureStatus();

  const parsed = inboundMailSchema.safeParse(guarded.json);
  if (!parsed.success) {
    const error = new AppError("CRM_VALIDATION_FAILED", {
      detail: {
        stage: "mail-inbound",
        fields: parsed.error.issues.map((issue) => issue.path.join(".")),
      },
      module: "mail",
    });
    await logHealthEvent(admin, error, { module: "mail" });
    return NextResponse.json(
      { ok: false, code: error.code, message: "The mail payload did not match the contract." },
      { status: 400 },
    );
  }

  const mail = parsed.data;

  try {
    let threadKey = mail.threadKey?.trim() || mail.providerMessageId;
    const reply = replyTokenFromAddress(mail.to);
    let tenantId: string;
    let tenantCode: string;

    if (reply.isReply) {
      const duplicate = await findMailByProviderId(admin, mail.providerMessageId);
      if (!duplicate.ok) {
        await logHealthEvent(admin, newMailFailure("duplicate_read_failed", duplicate.error.message), {
          module: "mail",
        });
        return failureStatus();
      }
      if (duplicate.data) {
        const delivery = await deliverStoredForward(admin, duplicate.data);
        if (delivery === "failed") return forwardFailed();
        return NextResponse.json({
          ok: true,
          state: duplicate.data.state,
          duplicate: true,
          delivery,
        });
      }

      if (!reply.token) {
        return storeReplyRefusal(admin, mail, {
          reason: "token_invalid",
          tenantId: null,
          threadKey,
        });
      }

      const used = await consumeReplyToken(admin, reply.token);
      if (!used.ok) {
        await logHealthEvent(admin, newMailFailure("token_read_failed", used.error.message), {
          module: "mail",
        });
        return failureStatus();
      }
      if ("refused" in used.data) {
        return storeReplyRefusal(admin, mail, {
          reason: used.data.refused,
          tenantId: used.data.tenantId,
          threadKey,
        });
      }

      tenantId = used.data.tenantId;
      threadKey = used.data.threadKey;

      const tenant = await findTenantById(admin, tenantId);
      if (!tenant.ok) {
        await logHealthEvent(admin, newMailFailure("tenant_read_failed", tenant.error.message), {
          module: "mail",
        });
        return failureStatus();
      }
      if (!tenant.data) {
        return storeReplyRefusal(admin, mail, {
          reason: "tenant_unknown",
          tenantId: null,
          threadKey,
        });
      }
      tenantCode = tenant.data.slug;
    } else {
      const code = tenantCodeFromAddress(mail.to);
      const tenant = code
        ? await findTenantByMailCode(admin, code)
        : { ok: true as const, data: null };

      if (!tenant.ok) {
        await logHealthEvent(
          admin,
          newMailFailure("tenant_read_failed", tenant.error.message),
          { module: "mail" },
        );
        return failureStatus();
      }

      if (!tenant.data) {
        const error = new AppError("CRM_TENANT_NOT_FOUND", {
          detail: { stage: "mail-inbound", code: code ?? "none" },
          module: "mail",
          message:
            "An inbound mail named a tenant code that does not exist, so the mail was stored as failed and not forwarded. Check the inbound address for this tenant and its slug.",
        });
        await logHealthEvent(admin, error, { module: "mail" });
        const stored = await recordInboundMail(admin, {
          tenantId: null,
          tenantCode: code ?? "none",
          address: mail.to,
          sender: mail.from,
          subject: mail.subject,
          bodyText: mail.text,
          threadKey,
          providerMessageId: mail.providerMessageId,
          mailCheck: mail.mailCheck,
          state: "failed",
          receivedAt: mail.receivedAt,
        });
        if (!stored.ok) {
          await logHealthEvent(admin, newMailFailure("store_failed"), { module: "mail" });
          return failureStatus();
        }
        return NextResponse.json({
          ok: true,
          state: "failed",
          duplicate: stored.data.duplicate,
        });
      }

      tenantId = tenant.data.id;
      tenantCode = tenant.data.slug;
    }

    const auth = mailAuthVerdict(mail.mailCheck);
    const contact = auth.verified
      ? await senderIsContact(admin, tenantId, mail.from)
      : { ok: true as const, data: false };

    if (!contact.ok) {
      await logHealthEvent(
        admin,
        newMailFailure("contact_read_failed", contact.error.message),
        { tenantId, module: "mail" },
      );
      return failureStatus();
    }

    const state = decideMailState({
      tenantResolved: true,
      verified: auth.verified,
      isContact: contact.data,
      autoSubmitted: isAutoSubmitted(mail.autoSubmitted),
    });

    // A new address on an existing thread is marked, never trusted. The stored
    // verified sender stays the reply target.
    const existing = await findVerifiedSender(admin, tenantId, threadKey);
    if (!existing.ok) {
      await logHealthEvent(
        admin,
        newMailFailure("sender_read_failed", existing.error.message),
        { tenantId, module: "mail" },
      );
    }
    const senderChanged = existing.ok && existing.data
      ? existing.data.address.toLowerCase() !== mail.from.toLowerCase()
      : false;

    if (state === "forwarded") {
      const recorded = await recordVerifiedSender(admin, {
        tenantId,
        threadKey,
        address: mail.from,
        mailCheck: { ...auth.results, autoSubmitted: isAutoSubmitted(mail.autoSubmitted) },
      });
      if (!recorded.ok) {
        await logHealthEvent(
          admin,
          newMailFailure("sender_store_failed", recorded.error.message),
          { tenantId, module: "mail" },
        );
      }
    }

    if (state === "unverified") {
      await logHealthEvent(
        admin,
        new AppError("CRM_MAIL_FAILED", {
          detail: {
            stage: "mail-check",
            providerMessageId: mail.providerMessageId,
            spf: auth.results.spf,
            dkim: auth.results.dkim,
            dmarc: auth.results.dmarc,
          },
          module: "mail",
          message:
            "An inbound mail failed the SPF, DKIM or DMARC check, so it was stored as unverified and not forwarded. Check the provider's mail check settings and the sending domain.",
        }),
        { tenantId, module: "mail" },
      );
    }

    // A mail that would go out takes one place in the inbound day counts. A
    // limit that stops it keeps the message and names the key that stopped it.
    let heldReason: string | null = null;
    if (state === "forwarded") {
      const reserved = await reserveInboundMail(admin, tenantId, mail.from);
      if (!reserved.allowed) heldReason = reserved.reason;
    }

    const stored = await recordInboundMail(admin, {
      tenantId,
      tenantCode,
      address: mail.to,
      sender: mail.from,
      subject: mail.subject,
      bodyText: mail.text,
      threadKey,
      providerMessageId: mail.providerMessageId,
      mailCheck: { ...auth.results, autoSubmitted: isAutoSubmitted(mail.autoSubmitted) },
      state: heldReason ? "held" : state,
      senderChanged,
      ...(heldReason ? { heldReason } : {}),
      receivedAt: mail.receivedAt,
    });

    if (!stored.ok) {
      // A stored message is the only reason a token stays spent. Give it back
      // so the provider retry can finish.
      if (reply.isReply && reply.token) {
        await releaseReplyToken(admin, reply.token);
      }
      await logHealthEvent(admin, newMailFailure("store_failed", stored.error.message), {
        tenantId,
        module: "mail",
      });
      return failureStatus();
    }

    // A forwarded row is one that passed every check, so it goes out here. A
    // duplicate may be a row whose send failed earlier, so it goes out again.
    const delivery = await deliverStoredForward(admin, stored.data.row);
    if (delivery === "failed") return forwardFailed();

    return NextResponse.json({
      ok: true,
      state: stored.data.row.state,
      duplicate: stored.data.duplicate,
      delivery,
    });
  } catch (cause) {
    await logHealthEvent(admin, newMailFailure("unexpected", cause), { module: "mail" });
    return failureStatus();
  }
}
