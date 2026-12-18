import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import { CLIENT_LINK_ACTOR, recordActivity } from "./activity";
import { query, type Result } from "./result";

/**
 * The join path of an invite. A visitor holds no session, so every call here
 * runs with the service role, and the invite's own row is the only thing that
 * says which business the person joins. The link names the invite; the
 * six-digit code is the secret.
 */

export type JoinStatus = "open" | "expired" | "accepted" | "locked" | "missing" | "wrong" | "ok";

export type JoinInvite = {
  status: JoinStatus;
  email: string;
  businessName: string;
  inviterName: string;
};

type JoinJson = {
  status: JoinStatus;
  email?: string;
  business_name?: string;
  inviter_name?: string;
};

export async function readJoinInvite(
  admin: SupabaseClient,
  inviteId: string,
): Promise<Result<JoinInvite>> {
  const result = await query<JoinJson>(() =>
    admin.rpc("team_invite_for_join", { p_invite_id: inviteId }),
  );
  if (!result.ok) return result;
  return {
    ok: true,
    data: {
      status: result.data.status,
      email: result.data.email ?? "",
      businessName: result.data.business_name ?? "",
      inviterName: result.data.inviter_name ?? "",
    },
  };
}

/** One code check. A wrong code is counted by the function, and three lock the invite. */
export async function checkJoinCode(
  admin: SupabaseClient,
  inviteId: string,
  code: string,
): Promise<Result<JoinStatus>> {
  const result = await query<JoinJson>(() =>
    admin.rpc("team_join_code", { p_invite_id: inviteId, p_code: code }),
  );
  if (!result.ok) return result;
  return { ok: true, data: result.data.status };
}

export type AcceptedJoin = { userId: string; email: string; needsSignIn: boolean };

type AcceptJson = { status: JoinStatus; tenant_id?: string };

/**
 * The login and the membership. An email that already has a login keeps its
 * password: the code proves the person owns the address, so the membership is
 * linked to the login that is already there. A failure after the login exists
 * deletes it, so a retry is not told the account already exists.
 */
export async function acceptJoin(
  admin: SupabaseClient,
  input: { inviteId: string; code: string; name: string; password: string | null },
): Promise<Result<AcceptedJoin | null>> {
  const checked = await checkJoinCode(admin, input.inviteId, input.code);
  if (!checked.ok) return checked;
  if (checked.data !== "ok") return { ok: true, data: null };

  const email = await readJoinInvite(admin, input.inviteId);
  if (!email.ok) return email;
  if (!email.data.email) {
    return {
      ok: false,
      error: new AppError("CRM_VALIDATION_FAILED", { detail: { field: "code" } }),
    };
  }
  const address = email.data.email;

  const existing = await query<{ id: string } | null>(() =>
    admin
      .from("profiles")
      .select("id")
      .eq("email", address)
      .maybeSingle<{ id: string }>(),
  );
  if (!existing.ok) return existing;

  let userId: string;
  let needsSignIn = false;
  let created = false;

  if (existing.data) {
    userId = existing.data.id;
    needsSignIn = true;
  } else {
    if (!input.password) {
      return {
        ok: false,
        error: new AppError("CRM_VALIDATION_FAILED", { detail: { field: "password" } }),
      };
    }
    const user = await admin.auth.admin.createUser({
      email: address,
      password: input.password,
      email_confirm: true,
    });
    if (user.error || !user.data.user) {
      return {
        ok: false,
        error: new AppError("CRM_LOGIN_INVITE_FAILED", {
          detail: { email: address, providerError: user.error?.message },
          cause: user.error,
        }),
      };
    }
    userId = user.data.user.id;
    created = true;
  }

  const accepted = await query<AcceptJson>(() =>
    admin.rpc("team_join_accept", {
      p_invite_id: input.inviteId,
      p_code: input.code,
      p_name: input.name,
      p_user_id: userId,
    }),
  );

  if (!accepted.ok || accepted.data.status !== "ok") {
    if (created) await admin.auth.admin.deleteUser(userId);
    if (!accepted.ok) return accepted;
    return { ok: true, data: null };
  }

  if (accepted.data.tenant_id) {
    await recordActivity({
      tenantId: accepted.data.tenant_id,
      actor: CLIENT_LINK_ACTOR,
      action: "team.joined",
      targetType: "team",
      targetLabel: input.name.trim() || address,
    });
  }

  return { ok: true, data: { userId, email: address, needsSignIn } };
}
