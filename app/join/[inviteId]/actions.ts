"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { resolveClientIp } from "@/lib/auth/client-ip";
import { acceptJoin, checkJoinCode } from "@/lib/db/team-join";
import {
  recordSignInEventSafely,
  resolveSignInAccountByEmail,
  resolveSignInAccountById,
} from "@/lib/db/sign-in-security";
import { TEAM_WORDS } from "@/lib/db/team";
import { AppError } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import { guardAction } from "@/lib/http/action-guard";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";

/**
 * The join page writes. The code is checked once here, and the accept repeats
 * the check inside one SQL function, so a second press after the code was used
 * cannot make a second person. The person signs in with the session the app
 * already uses, and lands on the dashboard of the business that invited them.
 */

export type JoinCheckState = { error: string | null; ok: boolean };
export type JoinDoneState = { error: string | null };

const inviteSchema = z.object({ inviteId: z.uuid(), code: z.string().regex(/^\d{6}$/) });

function codeCopy(status: string): string {
  if (status === "expired") return TEAM_WORDS.inviteExpired;
  if (status === "accepted") return TEAM_WORDS.inviteUsed;
  if (status === "locked") return TEAM_WORDS.inviteLocked;
  if (status === "missing") return TEAM_WORDS.inviteExpired;
  return TEAM_WORDS.joinWrongCode;
}

export async function checkCodeAction(input: unknown): Promise<JoinCheckState> {
  const admin = getAdminSupabase();
  if (!admin) return { error: "The app is not connected to its database yet.", ok: false };

  const parsed = inviteSchema.safeParse(input);
  if (!parsed.success) return { error: "Enter the six-digit code from your email.", ok: false };

  const guarded = await guardAction(
    {
      scope: "team-join-code",
      key: `${parsed.data.inviteId}`,
      limit: 10,
      windowMs: 60_000,
      maxBytes: 1_024,
      payload: parsed.data,
      timeoutMs: 10_000,
    },
    () => checkJoinCode(admin, parsed.data.inviteId, parsed.data.code),
  );
  if (!guarded.ok) return { error: "Too many tries. Wait a minute and try again.", ok: false };
  if (!guarded.value.ok) {
    await failAction(guarded.value.error, { module: "team" });
    return { error: "The code could not be checked. Try again.", ok: false };
  }
  if (guarded.value.data !== "ok") {
    return { error: codeCopy(guarded.value.data), ok: false };
  }
  return { error: null, ok: true };
}

const doneSchema = z.object({
  inviteId: z.uuid(),
  code: z.string().regex(/^\d{6}$/),
  name: z.string().trim().min(1, "Enter your name.").max(120),
  password: z.string().min(8, "Use at least 8 characters.").max(72),
});

export async function completeJoinAction(input: unknown): Promise<JoinDoneState> {
  const admin = getAdminSupabase();
  if (!admin) return { error: "The app is not connected to its database yet." };

  const parsed = doneSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Check the fields and try again." };
  }

  const guarded = await guardAction(
    {
      scope: "team-join-accept",
      key: parsed.data.inviteId,
      limit: 5,
      windowMs: 60_000,
      maxBytes: 2 * 1024,
      payload: parsed.data,
      timeoutMs: 20_000,
    },
    () => acceptJoin(admin, parsed.data),
  );
  if (!guarded.ok) return { error: "Too many tries. Wait a minute and try again." };

  const accepted = guarded.value;
  if (!accepted.ok) {
    if (accepted.error instanceof AppError) await failAction(accepted.error, { module: "team" });
    return { error: "You could not join this business. Ask the Owner for a new invite." };
  }
  if (!accepted.data) {
    return { error: TEAM_WORDS.inviteUsed };
  }

  if (accepted.data.needsSignIn) redirect("/login");

  const supabase = await getServerSupabase();
  if (!supabase) return { error: "The app is not connected to its database yet." };
  const requestHeaders = await headers();
  const ip = resolveClientIp(requestHeaders);
  const userAgent = requestHeaders.get("user-agent");
  const signed = await supabase.auth.signInWithPassword({
    email: accepted.data.email,
    password: parsed.data.password,
  });
  if (signed.error) {
    const account = await resolveSignInAccountByEmail(admin, accepted.data.email).catch(
      () => null,
    );
    if (account) {
      await recordSignInEventSafely(admin, {
        tenantId: account.tenantId,
        userId: account.userId,
        result: "failed",
        userAgent,
        ip,
      });
    }
    return { error: "Your account is ready. Sign in with the password you just set." };
  }

  const account = await resolveSignInAccountById(
    admin,
    signed.data.user?.id ?? accepted.data.userId,
  ).catch(() => null);
  if (account) {
    await recordSignInEventSafely(admin, {
      tenantId: account.tenantId,
      userId: account.userId,
      result: "signed_in",
      userAgent,
      ip,
    });
  }

  redirect("/dashboard");
}
