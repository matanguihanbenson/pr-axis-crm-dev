"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { newPasswordSchema } from "@/lib/auth/password";
import { resolveClientIp } from "@/lib/auth/client-ip";
import {
  readSignupAttemptState,
  recordSignupAttempt,
  SIGNUP_LOCK_MESSAGE,
} from "@/lib/auth/signup-rate-limit";
import { sendSignupVerificationCode } from "@/lib/db/onboarding";
import { createSelfServeTenant } from "@/lib/db/signup";
import {
  recordSignInEventSafely,
  resolveSignInAccountByEmail,
} from "@/lib/db/sign-in-security";
import { AppError } from "@/lib/errors";
import { logHealthEvent } from "@/lib/errors/log";
import type { AccountState } from "@/lib/forms/states";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";

const signUpSchema = z
  .object({
    email: z.string().trim().min(1, "Enter your email.").email("Enter a valid email address."),
    password: newPasswordSchema,
    confirmPassword: z.string().min(1, "Enter the password again."),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "The passwords do not match.",
  });

function fieldErrors(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    fields[String(issue.path[0] ?? "form")] ??= issue.message;
  }
  return fields;
}

export async function signUpAction(
  _previous: AccountState,
  formData: FormData,
): Promise<AccountState> {
  const parsed = signUpSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Check the form.",
      notice: null,
      fields: fieldErrors(parsed.error),
    };
  }

  const admin = getAdminSupabase();
  if (!admin) {
    return {
      error:
        "The app is not connected to its database yet. Contact pr-axis and we will finish the setup.",
      notice: null,
      fields: {},
    };
  }

  const requestHeaders = await headers();
  const ip = resolveClientIp(requestHeaders);
  const userAgent = requestHeaders.get("user-agent");
  const attempts = await readSignupAttemptState({ email: parsed.data.email, ip });
  if (!attempts.ok) {
    await logHealthEvent(
      admin,
      new AppError("CRM_SIGNUP_ATTEMPT_STORE_FAILED", {
        detail: { reason: attempts.error.message, code: attempts.error.code },
      }),
      { module: "auth" },
    );
    return {
      error: "Sign-up is unavailable right now. Try again in a few minutes.",
      notice: null,
      fields: {},
    };
  }
  if (attempts.data.lockout) {
    await logHealthEvent(
      admin,
      new AppError("CRM_RATE_LIMITED", {
        detail: {
          surface: "signup",
          reason: attempts.data.lockout,
          email: parsed.data.email.trim().toLowerCase(),
          ip,
        },
      }),
      { module: "auth" },
    );
    return { error: SIGNUP_LOCK_MESSAGE, notice: null, fields: {} };
  }

  // Counting before creation is what keeps a throttled sign-up from ever
  // producing a tenant, so it cannot later reach auto-activation. A store
  // error refuses the sign-up rather than letting it through unchecked.
  const counted = await recordSignupAttempt({ email: parsed.data.email, ip });
  if (!counted.ok) {
    await logHealthEvent(
      admin,
      new AppError("CRM_SIGNUP_ATTEMPT_STORE_FAILED", {
        detail: { reason: counted.error.message, code: counted.error.code },
      }),
      { module: "auth" },
    );
    return {
      error: "Sign-up is unavailable right now. Try again in a few minutes.",
      notice: null,
      fields: {},
    };
  }

  const created = await createSelfServeTenant(admin, parsed.data);
  if (!created.ok) {
    await logHealthEvent(admin, created.error, { module: "auth" });
    const field = created.error.detail.field;
    const reason =
      typeof created.error.detail.reason === "string"
        ? created.error.detail.reason
        : created.error.message;
    return {
      error: reason,
      notice: null,
      fields: typeof field === "string" ? { [field]: reason } : {},
    };
  }

  const supabase = await getServerSupabase();
  if (!supabase) {
    return {
      error:
        "Your account was created, but the app could not start a session. Sign in to continue.",
      notice: null,
      fields: {},
    };
  }

  const { data: signedIn, error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });
  if (error) {
    const account = await resolveSignInAccountByEmail(admin, parsed.data.email).catch(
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
    await logHealthEvent(
      admin,
      new AppError("CRM_LOGIN_INVITE_FAILED", {
        detail: {
          email: parsed.data.email,
          reason: `Sign-up succeeded but the new session failed: ${error.message}`,
        },
      }),
      { module: "auth" },
    );
    return {
      error: "Your account was created, but signing in failed. Sign in to continue.",
      notice: null,
      fields: {},
    };
  }

  const signedInUserId = signedIn.user?.id ?? created.data.userId;
  await recordSignInEventSafely(admin, {
    tenantId: created.data.tenant.id,
    userId: signedInUserId,
    result: "signed_in",
    userAgent,
    ip,
  });

  // A send failure must not lose the account: the verify page says so and
  // offers a resend.
  let sent = true;
  try {
    const result = await sendSignupVerificationCode(admin, created.data.tenant);
    if (!result.ok) {
      sent = false;
      await logHealthEvent(admin, result.error, { module: "auth" });
    }
  } catch (cause) {
    if (cause instanceof AppError) {
      sent = false;
      await logHealthEvent(admin, cause, { module: "auth" });
    } else {
      throw cause;
    }
  }

  redirect(sent ? "/onboarding/verify" : "/onboarding/verify?sent=0");
}
