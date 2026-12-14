/**
 * The three checks that stand between an inbound message and a forward (T-101,
 * T-102, T-104). Each is a pure function so it can be proved without a mail
 * provider, and the route applies them in one fixed order.
 */
export type MailCheckResults = {
  spf: string;
  dkim: string;
  dmarc: string;
};

export type MailVerdict = {
  verified: boolean;
  results: MailCheckResults;
};

const normalize = (value: string | null | undefined): string =>
  (value ?? "").trim().toLowerCase();

/**
 * The provider has already checked the mail. We accept only a pass on all
 * three: a missing result is unverified, never a pass.
 */
export function mailAuthVerdict(input: {
  spf?: string | null;
  dkim?: string | null;
  dmarc?: string | null;
}): MailVerdict {
  const results = {
    spf: normalize(input.spf),
    dkim: normalize(input.dkim),
    dmarc: normalize(input.dmarc),
  };
  return {
    verified:
      results.spf === "pass" && results.dkim === "pass" && results.dmarc === "pass",
    results,
  };
}

/**
 * An auto-submitted message is stored and closed. The header can carry a plain
 * `auto-replied` or a parameter list such as `auto-generated; from=...`.
 */
export function isAutoSubmitted(value: string | null | undefined): boolean {
  const token = normalize(value).split(";")[0]?.trim() ?? "";
  return token !== "" && token !== "no";
}

export type MailState = "unverified" | "forwarded" | "quarantined" | "failed";

/**
 * The one decision. A message is forwarded only when the tenant exists, the
 * three checks pass, the sender is a contact and the message is not
 * auto-submitted. Everything else has its own stored state.
 */
export function decideMailState(input: {
  tenantResolved: boolean;
  verified: boolean;
  isContact: boolean;
  autoSubmitted: boolean;
}): MailState {
  if (!input.tenantResolved) return "failed";
  if (input.autoSubmitted) return "quarantined";
  if (!input.verified) return "unverified";
  if (!input.isContact) return "quarantined";
  return "forwarded";
}

/**
 * The loop guard's last line: one reply per thread per day, even if a rule
 * above is missed. The reply path calls this before a send. No reply path is
 * built yet.
 */
export function canReplyOnThread(
  lastReplyAt: string | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!lastReplyAt) return true;
  const elapsed = now.getTime() - new Date(lastReplyAt).getTime();
  return Number.isFinite(elapsed) && elapsed >= 24 * 60 * 60 * 1000;
}
