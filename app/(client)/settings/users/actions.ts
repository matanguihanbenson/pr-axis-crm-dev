"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { recordActivity, userActor } from "@/lib/db/activity";
import { invitePerson } from "@/lib/db/team-invite";
import { listTeamPeople, makeOwner, personName, removePerson, TEAM_WORDS } from "@/lib/db/team";
import { AppError } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import { guardAction } from "@/lib/http/action-guard";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";

/**
 * The team screen writes through the SQL functions, which check the Owner role
 * again. Success is reported only after the function returns and, for an
 * invite, only after the sender reported that the mail left.
 */

export type TeamActionResult = { error: string | null };

const NOT_CHANGED = "The role was not changed. Try again.";

async function context() {
  const session = await getClientSession();
  if (!session.ok) throw session.error;
  if (!can(session.data.role, "settings.write") || session.data.role !== "client_admin") {
    throw new AppError("CRM_UNAUTHORIZED", { detail: { reason: "Role cannot change the team" } });
  }
  const supabase = await getServerSupabase();
  if (!supabase) throw new AppError("CRM_CONFIG_MISSING");
  return { session: session.data, supabase };
}

async function caught(cause: unknown, fallback: string, tenantId?: string): Promise<string> {
  if (!(cause instanceof AppError)) throw cause;
  await failAction(cause, { tenantId, module: "team" });
  return fallback;
}

const personSchema = z.object({ userId: z.uuid() });

export async function makeOwnerAction(input: unknown): Promise<TeamActionResult> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    const parsed = personSchema.safeParse(input);
    if (!parsed.success) {
      return {
        error: await failAction(
          new AppError("CRM_VALIDATION_FAILED", { detail: { issues: parsed.error.issues } }),
          { tenantId, module: "team" },
        ),
      };
    }

    const guarded = await guardAction(
      {
        scope: "team-role",
        key: session.userId,
        limit: 20,
        windowMs: 60_000,
        maxBytes: 2 * 1024,
        payload: parsed.data,
        timeoutMs: 15_000,
      },
      () => makeOwner(supabase, parsed.data.userId),
    );
    if (!guarded.ok) {
      return { error: await caught(new AppError("CRM_RATE_LIMITED"), NOT_CHANGED, tenantId) };
    }
    const result = guarded.value;
    if (!result.ok) {
      if (result.error.code === "CRM_CANNOT_DEMOTE_LAST_ADMIN") {
        return { error: await caught(result.error, TEAM_WORDS.lastOwner, tenantId) };
      }
      if (result.error.code === "CRM_USER_ALREADY_HAS_ROLE") {
        return { error: await caught(result.error, TEAM_WORDS.roleSame, tenantId) };
      }
      return { error: await caught(result.error, NOT_CHANGED, tenantId) };
    }

    revalidatePath("/settings/users");
    return { error: null };
  } catch (cause) {
    return { error: await caught(cause, NOT_CHANGED, tenantId) };
  }
}

const inviteSchema = z.object({ email: z.string().trim().toLowerCase().max(254).pipe(z.email()) });

export async function invitePersonAction(input: unknown): Promise<TeamActionResult> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    const parsed = inviteSchema.safeParse(input);
    if (!parsed.success) {
      return {
        error: await failAction(
          new AppError("CRM_VALIDATION_FAILED", { detail: { field: "email" } }),
          { tenantId, module: "team" },
        ),
      };
    }

    const guarded = await guardAction(
      {
        scope: "team-invite",
        key: session.userId,
        limit: 20,
        windowMs: 60_000,
        maxBytes: 2 * 1024,
        payload: parsed.data,
        timeoutMs: 20_000,
      },
      () => invitePerson(supabase, parsed.data.email),
    );
    if (!guarded.ok) {
      return { error: await caught(new AppError("CRM_RATE_LIMITED"), TEAM_WORDS.inviteFailed, tenantId) };
    }
    const result = guarded.value;
    if (!result.ok) {
      if (result.error.code === "CRM_USER_ALREADY_HAS_ROLE") {
        return { error: await caught(result.error, TEAM_WORDS.alreadyMember, tenantId) };
      }
      if (result.error.code === "CRM_INVITE_ALREADY_OPEN") {
        return { error: await caught(result.error, TEAM_WORDS.alreadyInvited, tenantId) };
      }
      return { error: await caught(result.error, TEAM_WORDS.inviteFailed, tenantId) };
    }

    await recordActivity({
      tenantId,
      actor: userActor(session),
      action: "team.invited",
      targetType: "team",
      targetLabel: parsed.data.email,
    });

    revalidatePath("/settings/users");
    return { error: null };
  } catch (cause) {
    return { error: await caught(cause, TEAM_WORDS.inviteFailed, tenantId) };
  }
}

export async function removePersonAction(input: unknown): Promise<TeamActionResult> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    const parsed = personSchema.safeParse(input);
    if (!parsed.success) {
      return {
        error: await failAction(
          new AppError("CRM_VALIDATION_FAILED", { detail: { issues: parsed.error.issues } }),
          { tenantId, module: "team" },
        ),
      };
    }

    const people = await listTeamPeople(supabase);
    const target = people.ok
      ? people.data.find((person) => person.userId === parsed.data.userId)
      : undefined;
    const removedLabel = target ? personName(target) : "Unknown team member";

    const guarded = await guardAction(
      {
        scope: "team-remove",
        key: session.userId,
        limit: 10,
        windowMs: 60_000,
        maxBytes: 2 * 1024,
        payload: parsed.data,
        timeoutMs: 20_000,
      },
      () => removePerson(supabase, parsed.data.userId),
    );
    if (!guarded.ok) {
      return { error: await caught(new AppError("CRM_RATE_LIMITED"), TEAM_WORDS.removeFailed, tenantId) };
    }
    const result = guarded.value;
    if (!result.ok) {
      if (result.error.code === "CRM_CANNOT_REMOVE_OWNER") {
        return { error: await caught(result.error, TEAM_WORDS.lastOwner, tenantId) };
      }
      return { error: await caught(result.error, TEAM_WORDS.removeFailed, tenantId) };
    }

    await recordActivity({
      tenantId,
      actor: userActor(session),
      action: "team.removed",
      targetType: "team",
      targetLabel: removedLabel,
    });

    // The login goes only when this was the person's last business, so a person
    // who belongs to two keeps the other one. The membership is already gone at
    // this point, so a failure here is reported as the defect it is.
    // Service role: the membership row is already gone, and the app must know
    // whether any other business still holds this person before it deletes the
    // login. The read is one count for one user id, and no tenant filter fits
    // it: the question is about every business at once.
    const admin = getAdminSupabase();
    if (admin) {
      const left = await admin
        .from("tenant_members")
        .select("id", { count: "exact", head: true })
        .eq("user_id", parsed.data.userId);
      if (!left.error && (left.count ?? 0) === 0) {
        const deleted = await admin.auth.admin.deleteUser(parsed.data.userId);
        if (deleted.error) {
          return {
            error: await caught(
              new AppError("CRM_MAIL_SEND_FAILED", {
                detail: { step: "remove-login", userId: parsed.data.userId },
              }),
              TEAM_WORDS.loginKept,
              tenantId,
            ),
          };
        }
      }
    }

    revalidatePath("/settings/users");
    return { error: null };
  } catch (cause) {
    return { error: await caught(cause, TEAM_WORDS.removeFailed, tenantId) };
  }
}
