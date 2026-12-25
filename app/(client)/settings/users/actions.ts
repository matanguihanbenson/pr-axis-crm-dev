"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { recordActivity, userActor } from "@/lib/db/activity";
import { planLimitRefusal } from "@/lib/db/limits";
import { invitePerson, resendInvite } from "@/lib/db/team-invite";
import {
  cancelInvite,
  leaveBusiness,
  makeOwner,
  removePerson,
  TEAM_WORDS,
  type PendingInvite,
} from "@/lib/db/team";
import { AppError } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import { guardAction } from "@/lib/http/action-guard";
import { getServerSupabase } from "@/lib/supabase/server";

/**
 * The team screen writes through the SQL functions, which check the Owner role
 * again. Success is reported only after the function returns and, for an
 * invite, only after the sender reported that the mail left.
 */

export type TeamActionResult = { error: string | null; invite?: PendingInvite };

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
const removeSchema = z.object({
  userId: z.uuid(),
  reason: z.string().trim().max(240).optional().nullable(),
});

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

    const refused = await planLimitRefusal(supabase, tenantId, "staff_seats");
    if (refused) return { error: refused };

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

const inviteIdSchema = z.object({ inviteId: z.uuid() });

export async function resendInviteAction(input: unknown): Promise<TeamActionResult> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    const parsed = inviteIdSchema.safeParse(input);
    if (!parsed.success) {
      return {
        error: await failAction(
          new AppError("CRM_VALIDATION_FAILED", { detail: { field: "inviteId" } }),
          { tenantId, module: "team" },
        ),
      };
    }

    let seatRefusal: string | null = null;
    const guarded = await guardAction(
      {
        scope: "team-invite-resend",
        key: session.userId,
        limit: 20,
        windowMs: 60_000,
        maxBytes: 2 * 1024,
        payload: parsed.data,
        timeoutMs: 20_000,
      },
      () =>
        resendInvite(supabase, parsed.data.inviteId, {
          beforeSend: async (prepared) => {
            if (!prepared.expired) return null;
            seatRefusal = await planLimitRefusal(supabase, tenantId!, "staff_seats");
            return seatRefusal;
          },
        }),
    );
    if (!guarded.ok) {
      return {
        error: await caught(new AppError("CRM_RATE_LIMITED"), TEAM_WORDS.resendFailed, tenantId),
      };
    }
    const result = guarded.value;
    if (!result.ok) {
      if (result.error.detail.seatRefusal) {
        return { error: String(result.error.detail.seatRefusal) };
      }
      if (result.error.code === "CRM_USER_NOT_FOUND") {
        return { error: await caught(result.error, TEAM_WORDS.inviteGone, tenantId) };
      }
      if (result.error.code === "CRM_USER_ALREADY_HAS_ROLE") {
        return { error: await caught(result.error, TEAM_WORDS.alreadyMember, tenantId) };
      }
      return { error: await caught(result.error, TEAM_WORDS.resendFailed, tenantId) };
    }

    revalidatePath("/settings/users");
    return { error: null, invite: result.data };
  } catch (cause) {
    return { error: await caught(cause, TEAM_WORDS.resendFailed, tenantId) };
  }
}

export async function cancelInviteAction(input: unknown): Promise<TeamActionResult> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    const parsed = inviteIdSchema.safeParse(input);
    if (!parsed.success) {
      return {
        error: await failAction(
          new AppError("CRM_VALIDATION_FAILED", { detail: { field: "inviteId" } }),
          { tenantId, module: "team" },
        ),
      };
    }

    const guarded = await guardAction(
      {
        scope: "team-invite-cancel",
        key: session.userId,
        limit: 20,
        windowMs: 60_000,
        maxBytes: 2 * 1024,
        payload: parsed.data,
        timeoutMs: 10_000,
      },
      () => cancelInvite(supabase, parsed.data.inviteId),
    );
    if (!guarded.ok) {
      return {
        error: await caught(new AppError("CRM_RATE_LIMITED"), TEAM_WORDS.cancelFailed, tenantId),
      };
    }
    const result = guarded.value;
    if (!result.ok) {
      if (result.error.code === "CRM_USER_NOT_FOUND") {
        return { error: await caught(result.error, TEAM_WORDS.inviteGone, tenantId) };
      }
      return { error: await caught(result.error, TEAM_WORDS.cancelFailed, tenantId) };
    }

    revalidatePath("/settings/users");
    return { error: null };
  } catch (cause) {
    return { error: await caught(cause, TEAM_WORDS.cancelFailed, tenantId) };
  }
}

export async function removePersonAction(input: unknown): Promise<TeamActionResult> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    const parsed = removeSchema.safeParse(input);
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
        scope: "team-remove",
        key: session.userId,
        limit: 10,
        windowMs: 60_000,
        maxBytes: 2 * 1024,
        payload: parsed.data,
        timeoutMs: 20_000,
      },
      () => removePerson(supabase, parsed.data.userId, parsed.data.reason),
    );
    if (!guarded.ok) {
      return { error: await caught(new AppError("CRM_RATE_LIMITED"), TEAM_WORDS.removeFailed, tenantId) };
    }
    const result = guarded.value;
    if (!result.ok) {
      if (
        result.error.code === "CRM_CANNOT_REMOVE_OWNER" ||
        result.error.code === "CRM_LAST_OWNER"
      ) {
        return {
          error: await caught(
            result.error,
            TEAM_WORDS.lastOwnerOf(session.tenant.business_name),
            tenantId,
          ),
        };
      }
      return { error: await caught(result.error, TEAM_WORDS.removeFailed, tenantId) };
    }

    revalidatePath("/settings/users");
    return { error: null };
  } catch (cause) {
    return { error: await caught(cause, TEAM_WORDS.removeFailed, tenantId) };
  }
}

export async function leaveBusinessAction(): Promise<TeamActionResult> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;

    const guarded = await guardAction(
      {
        scope: "team-leave",
        key: session.userId,
        limit: 10,
        windowMs: 60_000,
        maxBytes: 1024,
        payload: {},
        timeoutMs: 15_000,
      },
      () => leaveBusiness(supabase),
    );
    if (!guarded.ok) {
      return { error: await caught(new AppError("CRM_RATE_LIMITED"), TEAM_WORDS.leaveFailed, tenantId) };
    }
    const result = guarded.value;
    if (!result.ok) {
      if (
        result.error.code === "CRM_LAST_OWNER" ||
        result.error.code === "CRM_CANNOT_REMOVE_OWNER"
      ) {
        return {
          error: await caught(
            new AppError("CRM_LAST_OWNER", {
              detail: {
                ...result.error.detail,
                businessName:
                  String(result.error.detail.businessName ?? "") ||
                  session.tenant.business_name,
              },
              cause: result.error,
            }),
            TEAM_WORDS.lastOwnerOf(session.tenant.business_name),
            tenantId,
          ),
        };
      }
      return { error: await caught(result.error, TEAM_WORDS.leaveFailed, tenantId) };
    }

    revalidatePath("/settings/users");
    return { error: null };
  } catch (cause) {
    return { error: await caught(cause, TEAM_WORDS.leaveFailed, tenantId) };
  }
}
