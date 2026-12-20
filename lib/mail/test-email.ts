/** The words and the budget for the owner's one-click test email. */

export const TEST_EMAIL_LIMIT = { sends: 2, windowMs: 10 * 60_000 } as const;

export const TEST_EMAIL_COPY = {
  sending: "Sending the test email...",
  refused: "The email service refused the message. Check the sending domain in Settings, Email.",
  limited: "Wait a few minutes before you send another test.",
  notSetUp: "Email sending is not set up. Ask pr-axis to add the sender address.",
  noAddress: "Your account has no email address to send the test to.",
} as const;

/** The time the provider accepted the test, in the business time zone. */
export function testEmailTime(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(at);
}

export function testEmailSentLine(email: string, time: string): string {
  return `A test email was sent to ${email} at ${time}.`;
}
