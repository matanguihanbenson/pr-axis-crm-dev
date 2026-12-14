import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import {
  joinLink,
  sendTeamInviteMail,
  teamInviteMail,
  type TeamInviteSender,
} from "@/lib/mail/team-invite";
import { createInvite, deleteInvite, markInviteSent, type PendingInvite } from "./team";
import { query, type Result } from "./result";

/**
 * The one client invite path. It writes the row, sends the mail and marks the
 * row only when the sender reported success. A send that did not leave deletes
 * the row, so the list never shows an invite that never reached anyone.
 *
 * The sender is a parameter so a proof can read what it was given and send
 * nothing; the screen uses the real one.
 */
export async function invitePerson(
  supabase: SupabaseClient,
  email: string,
  send: TeamInviteSender = sendTeamInviteMail,
): Promise<Result<PendingInvite>> {
  const created = await createInvite(supabase, email);
  if (!created.ok) return created;

  const invite = created.data;
  const mail = teamInviteMail({
    to: invite.email,
    businessName: invite.businessName,
    inviterName: invite.inviterName,
    link: joinLink(invite.inviteId),
    code: invite.code,
  });

  try {
    await send(mail);
  } catch (cause) {
    await deleteInvite(supabase, invite.inviteId);
    return {
      ok: false,
      error: new AppError("CRM_MAIL_SEND_FAILED", {
        detail: {
          to: invite.email,
          step: "invite-send",
          thrown: cause instanceof Error ? cause.message : String(cause),
        },
        cause,
      }),
    };
  }

  // The mail left, so the row stays even when the mark fails: it is the only
  // record of the link, and the audit row of a late failure is written by the
  // health log of the caller.
  await markInviteSent(supabase, invite.inviteId);

  return {
    ok: true,
    data: {
      id: invite.inviteId,
      email: invite.email,
      createdAt: new Date().toISOString(),
      expiresAt: invite.expiresAt,
    },
  };
}
