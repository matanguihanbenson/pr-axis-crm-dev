"use server";

import { redirect } from "next/navigation";
import { getServerSupabase } from "@/lib/supabase/server";

export type LoginState = { error: string | null; notice: string | null };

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

  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    return { error: "Email or password is incorrect.", notice: null };
  }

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
