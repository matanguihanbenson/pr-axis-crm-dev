"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AppError } from "@/lib/errors";
import { logHealthEvent } from "@/lib/errors/log";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";
import {
  clearFailedLoginAttempts,
  isLoginLockedOut,
  recordFailedLoginAttempt,
} from "./login-attempts";

export type LoginState = { error: string | null; notice: string | null };

const LOCKOUT_MESSAGE = "Too many sign-in attempts. Try again in 15 minutes.";

/**
 * Sign in on the server so the session cookies are set correctly. The failure
 * message is always generic: it never says which field was wrong.
 */
export async function signInAction(
  _previous: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  if (!email || !password) {
    return { error: "Enter your email and password.", notice: null };
  }

  const supabase = await getServerSupabase();
  if (!supabase) {
    return {
      error: "The app is not connected to its database yet. Contact pr-axis and we will finish the setup.",
      notice: null,
    };
  }

  const forwarded = (await headers()).get("x-forwarded-for") ?? "unknown";
  const ip = forwarded.split(",")[0]?.trim() || "unknown";
  const admin = getAdminSupabase();
  const lockout = await isLoginLockedOut({ email, ip });

  if (!lockout.ok) {
    await logHealthEvent(admin, lockout.error, { module: "auth" });
  } else if (lockout.data) {
    await logHealthEvent(
      admin,
      new AppError("CRM_LOGIN_LOCKED_OUT", {
        detail: { reason: lockout.data, email: email.toLowerCase(), ip },
      }),
      { module: "auth" },
    );
    return { error: LOCKOUT_MESSAGE, notice: null };
  }

  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    const recorded = await recordFailedLoginAttempt({ email, ip });
    if (!recorded.ok) await logHealthEvent(admin, recorded.error, { module: "auth" });
    return { error: "Email or password is incorrect.", notice: null };
  }

  const cleared = await clearFailedLoginAttempts(email);
  if (!cleared.ok) await logHealthEvent(admin, cleared.error, { module: "auth" });

  redirect("/dashboard");
}

export async function requestPasswordResetAction(
  _previous: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim();
  if (!email) {
    return { error: "Enter your email first, then choose Forgot password.", notice: null };
  }

  const supabase = await getServerSupabase();
  if (!supabase) {
    return {
      error: "The app is not connected to its database yet. Contact pr-axis and we will finish the setup.",
      notice: null,
    };
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${appUrl}/auth/reset`,
  });

  // Always the same answer, so the form never reveals whether an account exists.
  return {
    error: null,
    notice: "If that email has an account, a reset link is on its way.",
  };
}

export async function signOutAction(): Promise<void> {
  const supabase = await getServerSupabase();
  await supabase?.auth.signOut();
  redirect("/login");
}
