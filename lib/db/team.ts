import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import { query, type Result } from "./result";

/** The guard raises a code in its message, so a refusal keeps its own code. */
const TEAM_CODES = [
  "CRM_UNAUTHORIZED",
  "CRM_CANNOT_DEMOTE_LAST_ADMIN",
  "CRM_USER_ALREADY_HAS_ROLE",
  "CRM_USER_NOT_FOUND",
  "CRM_VALIDATION_FAILED",
] as const;

function teamError(error: AppError): AppError {
  const thrown = String(error.detail.thrown ?? "");
  const code = TEAM_CODES.find((entry) => thrown.includes(entry));
  return code ? new AppError(code, { detail: error.detail, cause: error }) : error;
}

/**
 * The people who sign in for one business, and the invites that no one has
 * accepted yet. The reads and writes are SQL functions because the
 * `tenant_members` policy lets a person read only their own row; each function
 * re-checks the Owner role, so the page check is not the only lock.
 */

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
  createdAt: string;
  expiresAt: string;
};

/** The client word for each role. `Staff` is the admin panel's word. */
export function roleWord(role: TeamRole): string {
  return role === "client_admin" ? "Owner" : "Member";
}

/** The name to show: the saved name, or the email when there is none. */
export function personName(person: Pick<TeamPerson, "name" | "email">): string {
  return person.name.trim() || person.email;
}

export const TEAM_WORDS = {
  lastOwner: "A business always needs one Owner. Make someone else the Owner first.",
  invited: "Invited, not accepted yet",
} as const;

/** "Only two people can sign in to your business. Invite the rest of your team." */
export function teamCountSentence(people: number): string {
  const counted =
    people === 1 ? "Only one person" : `Only ${people === 2 ? "two" : people} people`;
  return `${counted} can sign in to your business. Invite the rest of your team.`;
}

export type TeamRow =
  | { kind: "person"; id: string; name: string; email: string; role: TeamRole; isYou: boolean }
  | { kind: "invite"; id: string; email: string };

/** The Owner first, then the others by name, then the invites not yet accepted. */
export function teamRows(
  people: TeamPerson[],
  invites: PendingInvite[],
  viewerId: string,
): TeamRow[] {
  const sorted = [...people].sort((a, b) => {
    if (a.role !== b.role) return a.role === "client_admin" ? -1 : 1;
    return personName(a).localeCompare(personName(b));
  });
  return [
    ...sorted.map((person) => ({
      kind: "person" as const,
      id: person.userId,
      name: personName(person),
      email: person.email,
      role: person.role,
      isYou: person.userId === viewerId,
    })),
    ...invites.map((invite) => ({ kind: "invite" as const, id: invite.id, email: invite.email })),
  ];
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

/** Writes the new Owner first and the actor second, inside one function. */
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

/** Writes the row only. No mail is sent in this batch. */
export async function invitePerson(
  supabase: SupabaseClient,
  email: string,
): Promise<Result<string>> {
  const result = await query<string>(() =>
    supabase.rpc("team_invite", { p_email: email }),
  );
  if (!result.ok) return { ok: false, error: teamError(result.error) };
  return { ok: true, data: result.data };
}
