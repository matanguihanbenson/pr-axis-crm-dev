import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import { lastOwnerBusiness, lastOwnerLine } from "@/lib/account-close";
import { query, type Result } from "./result";

/**
 * The people who sign in for one business, the invites that no one has accepted
 * yet, and the two writes the Owner has: a role move and a removal. The reads
 * and writes are SQL functions because the `tenant_members` policy lets a
 * person read only their own row; each function re-checks the Owner role, so
 * the page check is not the only lock.
 *
 * This file holds no mail and no server-only import, because the screen and its
 * client component read the words from here.
 */

/** The guard raises a code in its message, so a refusal keeps its own code. */
const TEAM_CODES = [
  "CRM_UNAUTHORIZED",
  "CRM_CANNOT_DEMOTE_LAST_ADMIN",
  "CRM_CANNOT_REMOVE_OWNER",
  "CRM_LAST_OWNER",
  "CRM_USER_ALREADY_HAS_ROLE",
  "CRM_USER_NOT_FOUND",
  "CRM_INVITE_ALREADY_OPEN",
  "CRM_VALIDATION_FAILED",
] as const;

function teamError(error: AppError): AppError {
  const thrown = String(error.detail.thrown ?? "");
  const code = TEAM_CODES.find((entry) => thrown.includes(entry));
  if (!code) return error;
  if (code === "CRM_LAST_OWNER") {
    const businessName = lastOwnerBusiness(error.detail);
    return new AppError(code, {
      detail: {
        ...error.detail,
        businessName,
        line: lastOwnerLine(businessName),
      },
      cause: error,
    });
  }
  return new AppError(code, { detail: error.detail, cause: error });
}

export type TeamRole = "client_admin" | "client_user";

export type TeamPerson = {
  userId: string;
  name: string;
  email: string;
  role: TeamRole;
  joinedAt: string | null;
};

export type PendingInvite = {
  id: string;
  email: string;
  role: TeamRole;
  sentAt: string;
  expiresAt: string;
};

/** The word for each role across the client app. D-432 sets it once. */
export function roleWord(role: TeamRole): string {
  return role === "client_admin" ? "Owner" : "Staff";
}

/** The name to show: the saved name, or the email when there is none. */
export function personName(person: Pick<TeamPerson, "name" | "email">): string {
  return person.name.trim() || person.email;
}

/**
 * Every word of this screen in one place: the presses, the confirms and the
 * toasts. A name or a business name goes in through the small functions.
 */
export const TEAM_WORDS = {
  lastOwner: "A business always needs one Owner. Make someone else the Owner first.",
  lastOwnerOf: (business: string) => lastOwnerLine(business),
  leaveBusiness: "Leave this business",
  leaveConfirm: (business: string) =>
    `Leave ${business}? You lose access at once. Your work stays.`,
  leaveDone: (business: string) => `You left ${business}. Your work stays.`,
  leaveFailed: "You were not removed from this business. Try again.",
  leaveLoading: (business: string) => `Leaving ${business}...`,
  leaveErrorTitle: "Not left",
  pendingTitle: "Pending invites",
  pendingDescription: "People who were invited and have not joined yet.",
  pendingEmpty: "No pending invites.",
  noStaffYet: "No staff yet. Invite someone to give them access.",
  resend: "Resend",
  resendLoading: (email: string) => `Resending the invite to ${email}...`,
  resendDone: (email: string) => `Invite sent again to ${email}. It works for 7 days.`,
  resendFailed: "The invite was not sent. Try again.",
  resendErrorTitle: "Invite not sent",
  cancelInvite: "Cancel invite",
  cancelLoading: (email: string) => `Cancelling the invite to ${email}...`,
  cancelDone: (email: string) => `The invite to ${email} was cancelled.`,
  cancelFailed: "The invite was not cancelled. Try again.",
  cancelErrorTitle: "Invite not cancelled",
  inviteGone: "That invite is no longer open. Reload the page.",
  makeOwner: "Make Owner",
  makeStaff: "Make Staff",
  remove: "Remove from this business",
  makeOwnerTitle: "Make the new Owner",
  makeOwnerConfirm: (name: string) =>
    `Make ${name} an Owner? They get the account settings and the team. You keep the Owner role.`,
  makeOwnerDone: (name: string) => `${name} is now an Owner.`,
  makeOwnerLoading: (name: string) => `Making ${name} an Owner...`,
  roleFailed: "The role was not changed. Try again.",
  roleSame: "That person already has this role.",
  removeTitle: "Remove from this business",
  removeConfirm: (name: string, business: string) =>
    `Remove ${name} from ${business}? They lose access at their next page load. Their work stays.`,
  removeTypeName: (name: string) => `Type ${name} to confirm.`,
  removeDone: (name: string, business: string) =>
    `${name} was removed from ${business}. Their work stays.`,
  removeFailed: "The person was not removed. Try again.",
  removeLoading: (name: string) => `Removing ${name}...`,
  removeErrorTitle: "Not removed",
  removeReasonHint: "Saved in the activity log and shown to the person in their notice.",
  loginKept: "The person was removed, but their login was not deleted. Contact pr-axis.",
  inviteSent: (email: string) => `Invite sent to ${email}. It works for 7 days.`,
  inviteFailed: "The invite was not sent. Try again.",
  inviteLoading: "Sending the invite...",
  alreadyMember: "This person is already in your team.",
  alreadyInvited: "That person is already invited. Check the invite that was sent.",
  inviteExpired: "This invite has expired. Ask the Owner for a new one.",
  inviteUsed: "This invite is already used. Ask the Owner for a new one.",
  inviteLocked: "Too many wrong codes. Ask the Owner for a new invite.",
  joinWrongCode: "That code is incorrect. Check the email and try again.",
  joinInTeam: "You are already in this team. Sign in to open it.",
} as const;

/** "Only two people can sign in to your business. Invite the rest of your team." */
export function teamCountSentence(people: number): string {
  const counted =
    people === 1 ? "Only one person" : `Only ${people === 2 ? "two" : people} people`;
  return `${counted} can sign in to your business. Invite the rest of your team.`;
}

export type TeamWorkCounts = {
  openTasks: number;
  openDeals: number;
  overdueTasks: number;
};

export type TeamWorkByPerson = Record<string, TeamWorkCounts>;

export const TEAM_WORK_LABELS = {
  openTasks: "Open tasks",
  openDeals: "Open deals",
  overdueTasks: "Overdue tasks",
} as const;

export const TEAM_SINGLE_MEMBER_LINE = "Only you are on this team.";

function zeroWork(): TeamWorkCounts {
  return { openTasks: 0, openDeals: 0, overdueTasks: 0 };
}

/** A member with no read row still shows plain zeros, never a blank. */
export function teamWorkFor(work: TeamWorkByPerson, userId: string): TeamWorkCounts {
  return work[userId] ?? zeroWork();
}

/** The Owner reads every row; a Staff member sees only their own row. */
export function visibleTeamPeople(
  people: TeamPerson[],
  viewerId: string,
  viewerRole: TeamRole,
): TeamPerson[] {
  if (viewerRole === "client_admin") return [...people];
  return people.filter((person) => person.userId === viewerId);
}

/**
 * The one line above the list. Only the Owner compares people, so a Staff
 * member gets no line that could expose another member's count.
 */
export function teamBusiestLine(
  people: TeamPerson[],
  work: TeamWorkByPerson,
  viewerRole: TeamRole,
  memberCount = people.length,
): string | null {
  const first = people[0];
  if (viewerRole !== "client_admin" || !first) return null;
  if (memberCount <= 1) return TEAM_SINGLE_MEMBER_LINE;

  let busiest = first;
  let count = teamWorkFor(work, busiest.userId).openTasks;
  for (const person of people.slice(1)) {
    const next = teamWorkFor(work, person.userId).openTasks;
    if (next > count) {
      busiest = person;
      count = next;
    }
  }
  return `Most open tasks: ${personName(busiest)}, ${count}`;
}

export type TeamWorkLinks = {
  openTasks: string | null;
  openDeals: string | null;
  overdueTasks: string | null;
};

/**
 * Only the Pipeline board has an exact owner filter. Tasks has no owner filter
 * or overdue filter, so those counts stay plain text.
 */
export function teamWorkLinks(userId: string, options: { dealList: boolean }): TeamWorkLinks {
  return {
    openTasks: null,
    openDeals: options.dealList ? `/pipeline?owner=${encodeURIComponent(userId)}` : null,
    overdueTasks: null,
  };
}

export type TeamRow = {
  kind: "person";
  id: string;
  name: string;
  email: string;
  role: TeamRole;
  isYou: boolean;
};

/** The Owner first, then the others by name. Pending invites have their own list. */
export function teamRows(people: TeamPerson[], viewerId: string): TeamRow[] {
  return [...people]
    .sort((a, b) => {
      if (a.role !== b.role) return a.role === "client_admin" ? -1 : 1;
      return personName(a).localeCompare(personName(b));
    })
    .map((person) => ({
      kind: "person" as const,
      id: person.userId,
      name: personName(person),
      email: person.email,
      role: person.role,
      isYou: person.userId === viewerId,
    }));
}

export async function listTeamPeople(supabase: SupabaseClient): Promise<Result<TeamPerson[]>> {
  const result = await query<
    Array<{
      user_id: string;
      full_name: string | null;
      email: string;
      role: TeamRole;
      joined_at: string | null;
    }>
  >(() => supabase.rpc("team_list_people"));

  if (!result.ok) return { ok: false, error: teamError(result.error) };
  return {
    ok: true,
    data: (result.data ?? []).map((row) => ({
      userId: row.user_id,
      name: row.full_name ?? "",
      email: row.email,
      role: row.role,
      joinedAt: row.joined_at,
    })),
  };
}

/** Adds the new Owner and keeps the current Owner, inside one function. */
export async function makeOwner(
  supabase: SupabaseClient,
  userId: string,
): Promise<Result<string>> {
  const result = await query<string>(() =>
    supabase.rpc("team_make_owner", { p_user_id: userId }),
  );
  if (!result.ok) return { ok: false, error: teamError(result.error) };
  return { ok: true, data: result.data };
}

export type CreatedInvite = {
  inviteId: string;
  email: string;
  code: string;
  expiresAt: string;
  businessName: string;
  inviterName: string;
};

type InviteJson = {
  invite_id: string;
  email: string;
  code: string;
  expires_at: string;
  business_name: string;
  inviter_name: string;
};

/** One row and one six-digit code. The mail is the caller's step. */
export async function createInvite(
  supabase: SupabaseClient,
  email: string,
): Promise<Result<CreatedInvite>> {
  const result = await query<InviteJson>(() => supabase.rpc("team_invite", { p_email: email }));
  if (!result.ok) return { ok: false, error: teamError(result.error) };
  const row = result.data;
  return {
    ok: true,
    data: {
      inviteId: row.invite_id,
      email: row.email,
      code: row.code,
      expiresAt: row.expires_at,
      businessName: row.business_name,
      inviterName: row.inviter_name,
    },
  };
}

/** The send worked: the row is marked and the audit row is written. */
export async function markInviteSent(
  supabase: SupabaseClient,
  inviteId: string,
): Promise<Result<string>> {
  const result = await query<string>(() =>
    supabase.rpc("team_invite_mark_sent", { p_invite_id: inviteId }),
  );
  if (!result.ok) return { ok: false, error: teamError(result.error) };
  return { ok: true, data: result.data };
}

/** The send failed: the row goes, so no open link is left behind. */
export async function deleteInvite(
  supabase: SupabaseClient,
  inviteId: string,
): Promise<Result<null>> {
  const result = await query<null>(async () => {
    const { error } = await supabase.rpc("team_invite_delete", { p_invite_id: inviteId });
    return { data: null, error };
  });
  if (!result.ok) return { ok: false, error: teamError(result.error) };
  return { ok: true, data: null };
}

export type PreparedInviteResend = {
  inviteId: string;
  email: string;
  role: TeamRole;
  code: string;
  expiresAt: string;
  businessName: string;
  inviterName: string;
  expired: boolean;
};

type ResendPrepareJson = {
  invite_id: string;
  email: string;
  role: string;
  code: string;
  expires_at: string;
  business_name: string;
  inviter_name: string;
  expired: boolean;
};

/** Makes a fresh code for one invite without changing the row yet. */
export async function prepareInviteResend(
  supabase: SupabaseClient,
  inviteId: string,
): Promise<Result<PreparedInviteResend>> {
  const result = await query<ResendPrepareJson>(() =>
    supabase.rpc("team_invite_resend_prepare", { p_invite_id: inviteId }),
  );
  if (!result.ok) return { ok: false, error: teamError(result.error) };
  const row = result.data;
  return {
    ok: true,
    data: {
      inviteId: row.invite_id,
      email: row.email,
      role: row.role === "client_admin" ? "client_admin" : "client_user",
      code: row.code,
      expiresAt: row.expires_at,
      businessName: row.business_name,
      inviterName: row.inviter_name,
      expired: row.expired === true,
    },
  };
}

type ResendCommitJson = {
  email: string;
  expires_at: string;
  sent_at: string;
};

/** After the resend mail leaves: rotates the code and sets the new 7-day window. */
export async function commitInviteResend(
  supabase: SupabaseClient,
  inviteId: string,
  code: string,
): Promise<Result<{ email: string; expiresAt: string; sentAt: string }>> {
  const result = await query<ResendCommitJson>(() =>
    supabase.rpc("team_invite_resend_commit", { p_invite_id: inviteId, p_code: code }),
  );
  if (!result.ok) return { ok: false, error: teamError(result.error) };
  return {
    ok: true,
    data: {
      email: result.data.email,
      expiresAt: result.data.expires_at,
      sentAt: result.data.sent_at,
    },
  };
}

/** Cancels an open or expired invite and returns its email. */
export async function cancelInvite(
  supabase: SupabaseClient,
  inviteId: string,
): Promise<Result<string>> {
  const result = await query<string>(() =>
    supabase.rpc("team_invite_cancel", { p_invite_id: inviteId }),
  );
  if (!result.ok) return { ok: false, error: teamError(result.error) };
  return { ok: true, data: result.data };
}

/** Removes a Member. The Owner and the Owner's own row are refused by the function. */
export async function removePerson(
  supabase: SupabaseClient,
  userId: string,
  reason?: string | null,
): Promise<Result<string>> {
  const trimmed = reason?.trim() || null;
  const result = await query<string>(() =>
    supabase.rpc("team_remove", { p_user_id: userId, p_reason: trimmed }),
  );
  if (!result.ok) return { ok: false, error: teamError(result.error) };
  return { ok: true, data: result.data };
}

/** Leaves the active business. The last open Owner is refused by the function. */
export async function leaveBusiness(supabase: SupabaseClient): Promise<Result<string>> {
  const result = await query<string>(() => supabase.rpc("team_leave_business"));
  if (!result.ok) return { ok: false, error: teamError(result.error) };
  return { ok: true, data: result.data };
}
