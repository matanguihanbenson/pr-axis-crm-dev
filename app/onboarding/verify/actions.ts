"use server";

import { redirect } from "next/navigation";
import { resolveSessionOnboardingAccess } from "@/lib/onboarding-access";
import { clearOnboardingGrant } from "@/lib/onboarding-session";
import { resendSignupVerificationCode, verifySignupEmailCode } from "@/lib/db/onboarding";
import { AppError } from "@/lib/errors";
import { getAdminSupabase } from "@/lib/supabase/admin";

export type VerifyState = { error: string | null; notice: string | null };

export async function verifySignupCodeAction(
  _previous: VerifyState,
  formData: FormData,
): Promise<VerifyState> {
  const code = String(formData.get("code") ?? "").trim();
  if (!/^\d{6}$/.test(code)) {
    return { error: "Enter the six-digit code from your email.", notice: null };
  }

  const admin = getAdminSupabase();
  if (!admin) {
    return {
      error: "The app is not connected to its database yet. Contact pr-axis and we will finish the setup.",
      notice: null,
    };
  }

  const access = await resolveSessionOnboardingAccess();
  if (!access.ok) {
    return { error: "Sign in again to verify your email.", notice: null };
  }

  try {
    const verified = await verifySignupEmailCode(admin, access.data.tenant, code);
    if (!verified.ok) return { error: verified.error.message, notice: null };
    // A self-serve owner keeps the session path: an onboarding_access grant
    // would make resolveOnboardingAccess report the invited code path, and
    // that path must never auto-activate. A stale invite grant from another
    // business is cleared for the same reason.
    await clearOnboardingGrant();
  } catch (cause) {
    if (cause instanceof AppError) {
      const reason = cause.detail.reason;
      return { error: typeof reason === "string" ? reason : cause.message, notice: null };
    }
    throw cause;
  }

  redirect("/onboarding");
}

export async function resendSignupCodeAction(): Promise<VerifyState> {
  const admin = getAdminSupabase();
  if (!admin) {
    return { error: "The app is not connected to its database yet.", notice: null };
  }

  const access = await resolveSessionOnboardingAccess();
  if (!access.ok) {
    return { error: "Sign in again to send a new code.", notice: null };
  }

  try {
    const sent = await resendSignupVerificationCode(admin, access.data.tenant);
    if (!sent.ok) return { error: sent.error.message, notice: null };
  } catch (cause) {
    if (cause instanceof AppError) {
      const reason = cause.detail.reason;
      return { error: typeof reason === "string" ? reason : cause.message, notice: null };
    }
    throw cause;
  }

  return { error: null, notice: "We sent a new code. Check your email." };
}
