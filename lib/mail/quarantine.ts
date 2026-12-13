import { userMessage, type ErrorCode } from "@/lib/errors";

/**
 * The reason a quarantined or refused message sits on the client's list. Each
 * reason has one sentence in the error catalogue, so the screen, the health
 * event and the test read the same words.
 */
export const QUARANTINE_REASONS = [
  "stranger",
  "auto_submitted",
  "token_invalid",
  "token_unknown",
  "token_used",
  "token_expired",
  "tenant_unknown",
  "not_verified",
  "unknown",
] as const;

export type QuarantineReason = (typeof QUARANTINE_REASONS)[number];

const REASON_CODES: Record<QuarantineReason, ErrorCode> = {
  stranger: "CRM_MAIL_QUARANTINE_STRANGER",
  auto_submitted: "CRM_MAIL_QUARANTINE_AUTO",
  token_invalid: "CRM_MAIL_QUARANTINE_TOKEN_INVALID",
  token_unknown: "CRM_MAIL_QUARANTINE_TOKEN_UNKNOWN",
  token_used: "CRM_MAIL_QUARANTINE_TOKEN_USED",
  token_expired: "CRM_MAIL_QUARANTINE_TOKEN_EXPIRED",
  tenant_unknown: "CRM_MAIL_QUARANTINE_TENANT_UNKNOWN",
  not_verified: "CRM_MAIL_QUARANTINE_UNVERIFIED",
  unknown: "CRM_MAIL_QUARANTINE_UNKNOWN",
};

export function isQuarantineReason(value: unknown): value is QuarantineReason {
  return typeof value === "string" && (QUARANTINE_REASONS as readonly string[]).includes(value);
}

export function quarantineReasonCode(reason: QuarantineReason): ErrorCode {
  return REASON_CODES[reason];
}

export function quarantineReasonText(reason: QuarantineReason): string {
  return userMessage(REASON_CODES[reason]);
}

/** A refused row names its own reason. A quarantined row names its cause. */
export function quarantineReasonFor(row: {
  state: string;
  refusal_reason: string | null;
  mail_check: Record<string, unknown> | null;
}): QuarantineReason {
  if (row.state === "refused") {
    return isQuarantineReason(row.refusal_reason) ? row.refusal_reason : "unknown";
  }
  // A row that failed the mail check is its own reason: no person can act on
  // "stranger" when the real cause is a broken SPF record.
  if (row.state === "unverified") return "not_verified";
  return row.mail_check?.autoSubmitted ? "auto_submitted" : "stranger";
}
