"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { invitePerson, makeOwner } from "@/lib/db/team";
import { AppError } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import { guardAction } from "@/lib/http/action-guard";
import { getServerSupabase } from "@/lib/supabase/server";

/**
 * The team screen writes through the two SQL functions, which check the Owner
 * role again. Success is reported only after the function returns, so a toast
 * never runs ahead of the row.
 */

export type TeamActionResult = { error: string | null };

const NOT_CHANGED = "The role was not changed. Try again.";
const NOT_INVITED = "The invite was not saved. Try again.";
const ALREADY_MEMBER = "This person is already in your team.";
const INVITE_OPEN = "An invite is already open for this email. Send it again, or wait.";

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

const roleSchema = z.object({ userId: z.uuid() });

export async function makeOwnerAction(input: unknown): Promise<TeamActionResult> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    const parsed = roleSchema.safeParse(input);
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
    if (!guarded.ok) return { error: await caught(new AppError("CRM_RATE_LIMITED"), NOT_CHANGED, tenantId) };
    const result = guarded.value;
    if (!result.ok) {
      if (result.error.code === "CRM_CANNOT_DEMOTE_LAST_ADMIN") {
        return {
          error: await caught(result.error, "A business always needs one Owner.", tenantId),
        };
      }
      if (result.error.code === "CRM_USER_ALREADY_HAS_ROLE") {
        return { error: await caught(result.error, "That person already has this role.", tenantId) };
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
        timeoutMs: 15_000,
      },
      () => invitePerson(supabase, parsed.data.email),
    );
    if (!guarded.ok) return { error: await caught(new AppError("CRM_RATE_LIMITED"), NOT_INVITED, tenantId) };
    const result = guarded.value;
    if (!result.ok) {
      const thrown = String(result.error.detail.thrown ?? "");
      if (result.error.code === "CRM_USER_ALREADY_HAS_ROLE") {
        return { error: await caught(result.error, ALREADY_MEMBER, tenantId) };
      }
      if (thrown.includes("tenant_invites_one_live_idx")) {
        return { error: await caught(result.error, INVITE_OPEN, tenantId) };
      }
      return { error: await caught(result.error, NOT_INVITED, tenantId) };
    }

    revalidatePath("/settings/users");
    return { error: null };
  } catch (cause) {
    return { error: await caught(cause, NOT_INVITED, tenantId) };
  }
}
