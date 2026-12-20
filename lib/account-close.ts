/** Plain words for closing an account, leaving a business and the last Owner guard. */
export const ACCOUNT_CLOSE_WORDS = {
  close: "Close my account",
  closeCardTitle: "Close your account",
  closeCardDescription: "Close your account and leave all your businesses.",
  closeTitle: "Close your account?",
  closeConfirm:
    "You lose access to all your businesses at once. Your data stays. pr-axis support can restore your account within 30 days.",
  closeLoading: "Closing your account...",
  closeDone: "Account closed",
  closeDoneDetail: "You no longer have access. pr-axis support can restore it within 30 days.",
  closeErrorTitle: "Account not closed",
  closedSignIn: "This account is closed. Contact pr-axis support to restore it.",
  restoreExpired: "This account was closed more than 30 days ago and can no longer be restored.",
  notClosed: "This account is not closed.",
  closeFailed: "Your account was not closed. Try again.",
  restoreFailed: "The account was not restored. Try again.",
  lastOwner: (business: string) =>
    `You are the only owner of ${business}. Make another owner first.`,
} as const;

export type AccountCloseWords = typeof ACCOUNT_CLOSE_WORDS;

export function lastOwnerLine(business: string): string {
  return ACCOUNT_CLOSE_WORDS.lastOwner(business.trim() || "this business");
}

/** The business name a database guard put in the error detail or message. */
export function lastOwnerBusiness(
  detail: { databaseDetails?: unknown; thrown?: unknown },
  marker = "CRM_LAST_OWNER",
): string {
  const fromDetails = typeof detail.databaseDetails === "string" ? detail.databaseDetails.trim() : "";
  if (fromDetails) return fromDetails;
  const thrown = String(detail.thrown ?? "");
  const anchor = `${marker}:`;
  const index = thrown.indexOf(anchor);
  if (index < 0) return "";
  return (thrown.slice(index + anchor.length).split(/\r?\n/)[0] ?? "").trim();
}
