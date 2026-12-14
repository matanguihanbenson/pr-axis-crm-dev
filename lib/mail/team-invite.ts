import "server-only";

import { APP_ORIGIN } from "@/lib/onboarding";
import { sendPlatformMessage } from "@/lib/providers/platform";

/**
 * The one invite mail of the team screen. The words live here, not in the
 * component and not in the onboarding copy: a new mail has its own file, and
 * the sender stays the platform's one email path.
 */

export type TeamInviteMail = {
  to: string;
  subject: string;
  body: string;
  link: string;
  code: string;
};

/** The join page the person opens. The row id names the invite, the code is the secret. */
export function joinLink(inviteId: string, origin: string = APP_ORIGIN): string {
  return `${origin}/join/${inviteId}`;
}

export type TeamInviteMailInput = {
  to: string;
  businessName: string;
  inviterName: string;
  link: string;
  code: string;
};

export function teamInviteMail(input: TeamInviteMailInput): TeamInviteMail {
  return {
    to: input.to,
    link: input.link,
    code: input.code,
    subject: `${input.inviterName} invited you to ${input.businessName}`,
    body: [
      "Hi,",
      "",
      `${input.inviterName} invited you to ${input.businessName} on pr-axis.`,
      "",
      `Open this link to set your name and password: ${input.link}`,
      "",
      `Your code is: ${input.code}`,
      "",
      "The link and the code work for 7 days. If they expire, ask " +
        `${input.inviterName} for a new invite.`,
      "",
      "pr-axis",
    ].join("\n"),
  };
}

export type TeamInviteSender = (mail: TeamInviteMail) => Promise<void>;

/** The real send. It throws when the mail did not leave, so no caller reports success. */
export const sendTeamInviteMail: TeamInviteSender = async (mail) => {
  await sendPlatformMessage({
    channel: "email",
    to: mail.to,
    subject: mail.subject,
    body: mail.body,
  });
};
