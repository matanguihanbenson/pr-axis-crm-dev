"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { ACCOUNT_CLOSE_WORDS } from "@/lib/account-close";
import { AppError } from "@/lib/errors";
import { logHealthEvent } from "@/lib/errors/log";
import type { AccountState } from "@/lib/forms/states";
import { newPasswordFormSchema } from "./password";
import {
  PASSWORD_RESET_COOKIE,
  PASSWORD_RESET_PATH,
  passwordResetRedirect,
} from "./password-reset";
import { PASSWORD_RESET_EXPIRED_MESSAGE } from "./password-reset-copy";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";
import {
  recordSignInEventSafely,
  resolveSignInAccountByEmail,
  resolveSignInAccountById,
} from "@/lib/db/sign-in-security";
import type { SignInEventResult } from "@/lib/db/sign-in-security";
import {
  CAPTCHA_AFTER_FAILURES,
  clearFailedLoginAttempts,
  readSignInAttemptState,
  recordLoginAttempt,
} from "./login-attempts";
import { enforcePublicAbuseLimit } from "@/lib/security/public-abuse";
import { waitForLoginDelay } from "@/lib/security/public-limits";
import { resolveClientIp } from "./client-ip";
import { verifyTurnstile } from "./turnstile";

export type LoginState = {
  error: string | null;
  notice: string | null;
  captchaRequired: boolean;
};

// SEC-103. The wait is stated plainly and is the same for a known and an
// unknown email, so the screen never says whether the address has an account.
const LOCKOUT_MESSAGE = "Too many sign-in attempts. Try again in 15 minutes.";
const CAPTCHA_MESSAGE = "The verification could not be confirmed. Please try again.";
const BURST_MESSAGE = "You are doing that too quickly. Wait a moment and try again.";
const MAX_IN_FLIGHT_PER_EMAIL = 5;

// A per-instance burst guard, not the security control. Vercel may run several
// instances, so the database lockout remains the durable limit.
const inFlightByEmail = new Map<string, number>();

function acquireSignInSlot(email: string): boolean {
  const key = email.trim().toLowerCase();
  const current = inFlightByEmail.get(key) ?? 0;
  if (current >= MAX_IN_FLIGHT_PER_EMAIL) return false;
  inFlightByEmail.set(key, current + 1);
  return true;
}

function releaseSignInSlot(email: string) {
  const key = email.trim().toLowerCase();
  const current = inFlightByEmail.get(key) ?? 0;
  if (current <= 1) inFlightByEmail.delete(key);
  else inFlightByEmail.set(key, current - 1);
}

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
    return { error: "Enter your email and password.", notice: null, captchaRequired: false };
  }
  if (!acquireSignInSlot(email)) {
    return { error: BURST_MESSAGE, notice: null, captchaRequired: false };
  }

  try {
    return await performSignIn(email, password, formData);
  } finally {
    releaseSignInSlot(email);
  }
}

async function performSignIn(
  email: string,
  password: string,
  formData: FormData,
): Promise<LoginState> {
  const supabase = await getServerSupabase();
  if (!supabase) {
    return {
      error:
        "The app is not connected to its database yet. Contact pr-axis and we will finish the setup.",
      notice: null,
      captchaRequired: false,
    };
  }

  const requestHeaders = await headers();
  const ip = resolveClientIp(requestHeaders);
  const userAgent = requestHeaders.get("user-agent");
  const admin = getAdminSupabase();
  const abuse = await enforcePublicAbuseLimit("loginAttempt", ip);
  if (!abuse.ok) {
    return { error: abuse.error, notice: null, captchaRequired: false };
  }

  const logSignInEvent = async (
    result: SignInEventResult,
    lookup: () => Promise<{ userId: string; tenantId: string } | null>,
  ) => {
    if (!admin) return;
    try {
      const account = await lookup();
      if (!account) return;
      await recordSignInEventSafely(admin, {
        tenantId: account.tenantId,
        userId: account.userId,
        result,
        userAgent,
        ip,
      });
    } catch (cause) {
      await logHealthEvent(
        admin,
        new AppError("CRM_DATA_FAILED", {
          detail: { stage: "sign-in-event", reason: cause instanceof Error ? cause.message : "unknown" },
        }),
        { module: "auth" },
      );
    }
  };

  const attempts = await readSignInAttemptState({ email, ip });
  if (!attempts.ok) {
    await logHealthEvent(admin, attempts.error, { module: "auth" });
  } else if (attempts.data.lockout) {
    await logHealthEvent(
      admin,
      new AppError("CRM_LOGIN_LOCKED_OUT", {
        detail: { reason: attempts.data.lockout, email: email.toLowerCase(), ip },
      }),
      { module: "auth" },
    );
    return { error: LOCKOUT_MESSAGE, notice: null, captchaRequired: false };
  }
  if (attempts.ok) await waitForLoginDelay(attempts.data.emailCount);
  let captchaRequired =
    attempts.ok && attempts.data.emailCount >= CAPTCHA_AFTER_FAILURES;

  if (captchaRequired) {
    const token = String(formData.get("cf-turnstile-response") ?? "");
    if (!(await verifyTurnstile(token, ip))) {
      return { error: CAPTCHA_MESSAGE, notice: null, captchaRequired: true };
    }
  }

  const { data: signedIn, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    await logSignInEvent("failed", () =>
      admin ? resolveSignInAccountByEmail(admin, email) : Promise.resolve(null),
    );
    const recorded = await recordLoginAttempt({ email, ip });
    if (!recorded.ok) {
      await logHealthEvent(admin, recorded.error, { module: "auth" });
    } else {
      captchaRequired = recorded.data.emailCount >= CAPTCHA_AFTER_FAILURES;
    }
    return { error: "Email or password is incorrect.", notice: null, captchaRequired };
  }

  const userId = signedIn.user?.id;
  if (userId) {
    // Service role: sign-in happens before any tenant is resolved, so this checks only the login's own closed flag.
    const profileRead = admin
      ? await admin
          .from("profiles")
          .select("closed_at")
          .eq("id", userId)
          .maybeSingle<{ closed_at: string | null }>()
      : await supabase
          .from("profiles")
          .select("closed_at")
          .eq("id", userId)
          .maybeSingle<{ closed_at: string | null }>();
    if (profileRead.data?.closed_at) {
      await supabase.auth.signOut();
      return { error: ACCOUNT_CLOSE_WORDS.closedSignIn, notice: null, captchaRequired: false };
    }
  }

  const cleared = await clearFailedLoginAttempts(email);
  if (!cleared.ok) await logHealthEvent(admin, cleared.error, { module: "auth" });

  if (userId) {
    await logSignInEvent("signed_in", () =>
      admin ? resolveSignInAccountById(admin, userId) : Promise.resolve(null),
    );
  }

  redirect("/dashboard");
}

export async function requestPasswordResetAction(
  _previous: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim();
  if (!email) {
    return {
      error: "Enter your email first, then choose Forgot password.",
      notice: null,
      captchaRequired: false,
    };
  }

  const supabase = await getServerSupabase();
  if (!supabase) {
    return {
      error:
        "The app is not connected to its database yet. Contact pr-axis and we will finish the setup.",
      notice: null,
      captchaRequired: false,
    };
  }

  // Keep the hosted send: Supabase owns the durable recovery-email throttle.
  // The hosted Reset Password template must send token_hash for cross-browser
  // links; see D-107.
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: passwordResetRedirect(),
  });
  if (error) {
    await logHealthEvent(
      getAdminSupabase(),
      new AppError("CRM_PASSWORD_RESET_FAILED", {
        detail: { reason: error.message, code: error.code ?? null },
      }),
      { module: "auth" },
    );
  }

  // Always the same answer, so the form never reveals whether an account exists.
  return {
    error: null,
    notice: "If that email has an account, a reset link is on its way.",
    captchaRequired: false,
  };
}

export async function resetPasswordAction(
  _previous: AccountState,
  formData: FormData,
): Promise<AccountState> {
  const parsed = newPasswordFormSchema.safeParse({
    newPassword: formData.get("newPassword"),
    confirmPassword: formData.get("confirmPassword"),
  });
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      fields[String(issue.path[0] ?? "form")] ??= issue.message;
    }
    return { error: parsed.error.issues[0]?.message ?? "Check the form.", notice: null, fields };
  }

  const supabase = await getServerSupabase();
  if (!supabase) {
    return {
      error:
        "The app is not connected to its database yet. Contact pr-axis and we will finish the setup.",
      notice: null,
      fields: {},
    };
  }

  const cookieStore = await cookies();
  if (cookieStore.get(PASSWORD_RESET_COOKIE)?.value !== "1") {
    return { error: PASSWORD_RESET_EXPIRED_MESSAGE, notice: null, fields: {} };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { error: PASSWORD_RESET_EXPIRED_MESSAGE, notice: null, fields: {} };
  }

  const { error } = await supabase.auth.updateUser({ password: parsed.data.newPassword });
  if (error) {
    await logHealthEvent(
      getAdminSupabase(),
      new AppError("CRM_PASSWORD_RESET_FAILED", {
        detail: { reason: error.message, code: error.code ?? null, userId: user.id },
      }),
      { module: "auth" },
    );
    return { error: "The password was not changed. Try again.", notice: null, fields: {} };
  }

  cookieStore.delete({ name: PASSWORD_RESET_COOKIE, path: PASSWORD_RESET_PATH });
  await supabase.auth.signOut();

  redirect("/login?reset=success");
}

export async function signOutAction(): Promise<void> {
  const supabase = await getServerSupabase();
  await supabase?.auth.signOut();
  redirect("/login");
}
