import { NextResponse } from "next/server";
import { z } from "zod";
import {
  findContactByEmail,
  findReplyByProviderMessageId,
  recordEmailReply,
} from "@/lib/db/email-replies";
import { findTenantByMailCode } from "@/lib/db/mail";
import { getPlatformResendKey } from "@/lib/email/resend";
import { AppError, type ErrorCode } from "@/lib/errors";
import { logHealthEvent } from "@/lib/errors/log";
import { tenantCodeFromAddress } from "@/lib/mail/address";
import { replyDomain } from "@/lib/mail/reply";
import {
  cleanReplyText,
  firstTwoLines,
  fullReplyText,
  htmlToPlainText,
  parseFromHeader,
} from "@/lib/mail/replies";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { verifyStandardWebhook } from "@/lib/webhooks/standard-signature";

export const runtime = "nodejs";

const RECIPIENT_LIST = z.union([z.string(), z.array(z.string())]);

const receivedEventSchema = z
  .object({
    type: z.literal("email.received"),
    created_at: z.string().optional(),
    data: z
      .object({
        email_id: z.string().min(1).max(200),
        from: z.string().optional().nullable(),
        to: RECIPIENT_LIST.optional().nullable(),
        subject: z.string().optional().nullable(),
        created_at: z.string().optional().nullable(),
      })
      .passthrough(),
  })
  .passthrough();

const receivedContentSchema = z
  .object({
    from: z.string().optional().nullable(),
    to: RECIPIENT_LIST.optional().nullable(),
    subject: z.string().optional().nullable(),
    text: z.string().optional().nullable(),
    html: z.string().optional().nullable(),
    created_at: z.string().optional().nullable(),
    headers: z.record(z.string(), z.unknown()).optional().nullable(),
  })
  .passthrough();

function normalizeRecipients(value: unknown): string[] {
  const raw = Array.isArray(value) ? value : typeof value === "string" ? [value] : [];
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    for (const part of item.split(",")) {
      const address = part.trim().toLowerCase();
      if (address && address.includes("@") && !out.includes(address)) out.push(address);
    }
  }
  return out;
}

function headerFrom(headers: Record<string, unknown> | null | undefined): string | null {
  if (!headers) return null;
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === "from" && typeof value === "string") return value;
  }
  return null;
}

function isoTime(value: string | null | undefined, fallback: string): string {
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return new Date(parsed).toISOString();
  }
  return fallback;
}

function refuse(status: 400 | 401): NextResponse {
  return new NextResponse(null, {
    status,
    headers: { "cache-control": "no-store" },
  });
}

function accepted(): NextResponse {
  return NextResponse.json({ ok: true }, { status: 200 });
}

async function health(
  admin: ReturnType<typeof getAdminSupabase>,
  code: ErrorCode,
  detail: Record<string, unknown>,
  tenantId?: string | null,
) {
  await logHealthEvent(admin, new AppError(code, { detail }), {
    tenantId: tenantId ?? null,
    module: "mail",
  });
}

/**
 * Resend inbound webhook (`email.received`). The signature is checked against
 * the raw body before anything else; unsigned or mismatched requests get a 401
 * with no detail. Other event types get a fast 200. The body is fetched from
 * Resend as plain text only and stored once per provider message id.
 */
export async function POST(request: Request) {
  const rawBody = await request.text();
  const secret = process.env.RESEND_WEBHOOK_SECRET?.trim() ?? "";
  const verified = verifyStandardWebhook({
    rawBody,
    id: request.headers.get("svix-id") ?? request.headers.get("webhook-id"),
    timestamp:
      request.headers.get("svix-timestamp") ?? request.headers.get("webhook-timestamp"),
    signature:
      request.headers.get("svix-signature") ?? request.headers.get("webhook-signature"),
    secret,
  });

  const admin = getAdminSupabase();

  if (!verified.ok) {
    if (verified.reason === "invalid_payload") {
      await health(admin, "CRM_UNAUTHORIZED", {
        stage: "resend-inbound",
        reason: verified.reason,
      });
      return refuse(400);
    }
    await health(admin, "CRM_UNAUTHORIZED", {
      stage: "resend-inbound",
      reason: verified.reason,
    });
    return refuse(401);
  }

  const envelope = z
    .object({ type: z.string().optional() })
    .passthrough()
    .safeParse(verified.json);
  if (!envelope.success || envelope.data.type !== "email.received") {
    // Anything that is not an inbound email event is ignored quickly.
    return accepted();
  }

  const event = receivedEventSchema.safeParse(verified.json);
  if (!event.success) {
    await health(admin, "CRM_MAIL_FAILED", {
      stage: "resend-inbound-payload",
      issues: event.error.issues.map((issue) => issue.path.join(".")),
    });
    return refuse(400);
  }

  if (!admin) {
    await health(admin, "CRM_CONFIG_MISSING", { stage: "resend-inbound" });
    return NextResponse.json({ ok: false }, { status: 503 });
  }

  const data = event.data.data;
  const emailId = data.email_id.trim();

  const existing = await findReplyByProviderMessageId(admin, emailId);
  if (!existing.ok) {
    await health(admin, "CRM_MAIL_FAILED", {
      stage: "resend-inbound-dedupe",
      emailId,
    });
    return NextResponse.json({ ok: false }, { status: 503 });
  }
  if (existing.data) return accepted();

  let key: string | null = null;
  try {
    key = await getPlatformResendKey();
  } catch {
    key = null;
  }
  if (!key) {
    await health(admin, "CRM_RESEND_NOT_CONFIGURED", {
      stage: "resend-inbound-content",
      emailId,
    });
    return NextResponse.json({ ok: false }, { status: 503 });
  }

  let rawContent: unknown;
  try {
    const response = await fetch(
      `https://api.resend.com/emails/receiving/${encodeURIComponent(emailId)}`,
      {
        method: "GET",
        headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!response.ok) {
      await health(admin, "CRM_MAIL_FAILED", {
        stage: "resend-inbound-content",
        emailId,
        httpStatus: response.status,
      });
      return NextResponse.json({ ok: false }, { status: 503 });
    }
    rawContent = await response.json();
  } catch (cause) {
    await health(admin, "CRM_MAIL_FAILED", {
      stage: "resend-inbound-content",
      emailId,
      thrown: cause instanceof Error ? cause.name : "unknown",
    });
    return NextResponse.json({ ok: false }, { status: 503 });
  }

  const parsedContent = receivedContentSchema.safeParse(rawContent);
  const content = parsedContent.success ? parsedContent.data : null;

  const rawFrom = content?.from ?? data.from ?? "";
  const identity = parseFromHeader(rawFrom, headerFrom(content?.headers));
  const fromEmail =
    identity.email ?? rawFrom.trim().slice(0, 320).toLowerCase() ?? "";
  const recipients = normalizeRecipients(content?.to ?? data.to);
  const toAddress = (recipients.join(", ") || "(none)").slice(0, 1000);
  const subject = (content?.subject ?? data.subject ?? "").trim().slice(0, 1000);
  const nowIso = new Date().toISOString();
  const receivedAt = isoTime(
    content?.created_at ?? data.created_at ?? event.data.created_at,
    nowIso,
  );

  const plainFull = fullReplyText(
    content?.text ?? (content?.html ? htmlToPlainText(content.html) : ""),
  );
  const bodyText = cleanReplyText(plainFull);
  if (!plainFull && !recipients.length) {
    await health(admin, "CRM_MAIL_FAILED", {
      stage: "resend-inbound-empty",
      emailId,
    });
    return NextResponse.json({ ok: false }, { status: 503 });
  }

  let tenantId: string | null = null;
  let contactId: string | null = null;
  let unmatchedReason: "business" | "contact" | null = null;

  const candidateTenantIds: string[] = [];
  const allowedDomain = replyDomain();
  for (const recipient of recipients) {
    const at = recipient.lastIndexOf("@");
    const domain = at > 0 ? recipient.slice(at + 1).trim().toLowerCase() : "";
    if (!allowedDomain || domain !== allowedDomain) continue;
    const code = tenantCodeFromAddress(recipient);
    if (!code) continue;
    const tenant = await findTenantByMailCode(admin, code);
    if (!tenant.ok) {
      await health(admin, "CRM_MAIL_FAILED", {
        stage: "resend-inbound-tenant",
        emailId,
      });
      return NextResponse.json({ ok: false }, { status: 503 });
    }
    if (tenant.data && !candidateTenantIds.includes(tenant.data.id)) {
      candidateTenantIds.push(tenant.data.id);
    }
  }

  if (candidateTenantIds.length === 1) {
    const matchedTenantId = candidateTenantIds[0]!;
    if (identity.email) {
      const contact = await findContactByEmail(admin, matchedTenantId, identity.email);
      if (!contact.ok) {
        await health(admin, "CRM_MAIL_FAILED", {
          stage: "resend-inbound-contact",
          emailId,
        });
        return NextResponse.json({ ok: false }, { status: 503 });
      }
      if (contact.data) {
        tenantId = matchedTenantId;
        contactId = contact.data.id;
      } else {
        unmatchedReason = "contact";
      }
    } else {
      unmatchedReason = "contact";
    }
  } else {
    // No business, or more than one business named by the recipients. Never
    // guess across businesses.
    unmatchedReason = "business";
  }

  const matched = tenantId !== null && contactId !== null;
  const stored = await recordEmailReply(admin, {
    tenantId: matched ? tenantId : null,
    contactId: matched ? contactId : null,
    matched,
    unmatchedReason: matched ? null : (unmatchedReason ?? "business"),
    fromEmail: fromEmail || "unknown",
    fromName: identity.name,
    toAddress,
    subject,
    bodyText,
    bodyFullText: plainFull,
    providerMessageId: emailId,
    receivedAt,
  });

  if (!stored.ok) {
    await health(
      admin,
      "CRM_MAIL_FAILED",
      {
        stage: "resend-inbound-store",
        emailId,
        preview: firstTwoLines(bodyText).join(" ").slice(0, 80),
      },
      tenantId,
    );
    return NextResponse.json({ ok: false }, { status: 503 });
  }

  return accepted();
}
