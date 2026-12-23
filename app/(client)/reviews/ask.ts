import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { dateInZone } from "@/lib/booking";
import { createOutboundMessage, markMessageResult } from "@/lib/db/messages";
import {
  dropReviewRequest,
  firstName,
  getReviewSettings,
  getReviewTarget,
  markReviewRequested,
  openReviewRequest,
  reviewRequestBody,
  reviewRequestSubject,
  type ReviewTarget,
} from "@/lib/db/reviews";
import { APP_ORIGIN } from "@/lib/onboarding";
import type { Tenant } from "@/lib/db/types";
import { userMessage } from "@/lib/errors";
import { sendMail, type MailSendReason } from "@/lib/mail/send";
import type { MailProvider } from "@/lib/mail/providers/types";
import { formatDateTime } from "@/lib/utils/format";

export type AskStatus = "sent" | "failed" | "already";

export type AskResult = {
  contactId: string;
  status: AskStatus;
  /** Plain words for the row. */
  message: string;
  askedAt: string | null;
};

export type AskAllResult = {
  count: number;
  sent: number;
  failed: number;
  already: number;
  results: AskResult[];
};

export type AskInput = {
  tenant: Pick<Tenant, "id" | "business_name" | "review_link" | "timezone">;
  contactId: string;
  /** The sender address the mail path needs; the action reads it from the platform. */
  from: string;
  now?: Date;
  provider?: MailProvider;
};

const SEND_FAILED = (): string => userMessage("CRM_MAIL_SEND_FAILED");

/**
 * `mail_outbox.reason` is free text, but the shared sender's `MailSendReason`
 * union does not list a review request yet and `lib/mail/send.ts` belongs to
 * another owner. The value is passed through untouched, so the outbox row says
 * `review`. Widen that union when the sender file is free to change.
 */
const REVIEW_REASON = "review" as MailSendReason;

function failed(contactId: string, message: string): AskResult {
  return { contactId, status: "failed", message, askedAt: null };
}

function alreadyAsked(contactId: string): AskResult {
  return { contactId, status: "already", message: "Already asked today.", askedAt: null };
}

/**
 * One request for one person. The message row is written before the send, so a
 * provider failure leaves a failed row and the person stays on the list. The
 * request date is written only after the provider accepts the mail.
 */
export async function askForReview(
  admin: SupabaseClient,
  input: AskInput,
): Promise<AskResult> {
  const now = input.now ?? new Date();
  const timeZone = input.tenant.timezone ?? "Asia/Manila";
  const { contactId } = input;

  const target = await getReviewTarget(admin, input.tenant.id, contactId);
  if (!target.ok) return failed(contactId, SEND_FAILED());
  if (!target.data) return failed(contactId, "This person is not on your list.");
  const person: ReviewTarget = target.data;

  if (!person.jobDone) return failed(contactId, "This job is not marked as done.");
  if (!person.email) return failed(contactId, "This person has no email address.");

  const settings = await getReviewSettings(admin, input.tenant.id);
  if (!settings.ok) return failed(contactId, SEND_FAILED());
  const google = settings.data.mode === "google";
  if (google && !settings.data.link) {
    return failed(contactId, "No Google review link is set in Settings.");
  }

  const today = dateInZone(now, timeZone);
  if (person.reviewLinkSentAt && dateInZone(new Date(person.reviewLinkSentAt), timeZone) === today) {
    return alreadyAsked(contactId);
  }

  // The token lives on the request row, so the mail can carry it before the
  // send. A failed send takes the row away again and leaves no open link.
  const invite = google ? null : await openReviewRequest(admin, input.tenant.id, contactId);
  if (invite && !invite.ok) return failed(contactId, SEND_FAILED());
  const reviewLink = google
    ? settings.data.link!
    : `${APP_ORIGIN.replace(/\/+$/, "")}/review/${invite!.ok ? invite!.data.token : ""}`;

  const body = reviewRequestBody({
    firstName: firstName(person.name),
    businessName: input.tenant.business_name,
    reviewLink,
  });
  const subject = reviewRequestSubject(input.tenant.business_name);

  const created = await createOutboundMessage(admin, input.tenant.id, {
    contactId,
    channel: "email",
    body,
    subject,
  });
  if (!created.ok) return failed(contactId, SEND_FAILED());

  const sent = await sendMail(
    admin,
    {
      tenantId: input.tenant.id,
      reason: REVIEW_REASON,
      workflowId: "pr-axis-review-request",
      messageKey: `review:${contactId}:${today}`,
      draft: {
        from: { address: input.from, name: input.tenant.business_name },
        to: [person.email],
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
    if (invite?.ok) await dropReviewRequest(admin, input.tenant.id, invite.data.id);
    return failed(contactId, sent.message);
  }

  await markMessageResult(admin, created.data.id, {
    status: "sent",
    providerMessageId: sent.providerMessageId,
  });

  const marked = await markReviewRequested(admin, input.tenant.id, contactId, now.toISOString());
  if (!marked.ok) return failed(contactId, SEND_FAILED());
  if (!marked.data) return alreadyAsked(contactId);

  return {
    contactId,
    status: "sent",
    message: `Asked ${formatDateTime(now.toISOString(), timeZone)}`,
    askedAt: now.toISOString(),
  };
}

/**
 * One person at a time, so one failure never stops the rest. `count` is what
 * the button names before anything is sent.
 */
export async function askAllForReview(
  admin: SupabaseClient,
  input: Omit<AskInput, "contactId"> & { contactIds: string[] },
): Promise<AskAllResult> {
  const results: AskResult[] = [];
  for (const contactId of input.contactIds) {
    results.push(
      await askForReview(admin, {
        tenant: input.tenant,
        contactId,
        from: input.from,
        ...(input.now === undefined ? {} : { now: input.now }),
        ...(input.provider ? { provider: input.provider } : {}),
      }),
    );
  }
  return {
    count: results.length,
    sent: results.filter((row) => row.status === "sent").length,
    failed: results.filter((row) => row.status === "failed").length,
    already: results.filter((row) => row.status === "already").length,
    results,
  };
}
