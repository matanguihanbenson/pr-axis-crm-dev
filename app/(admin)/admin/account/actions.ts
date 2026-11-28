"use server";

import { createClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getAdminSession } from "@/lib/auth/session";
import { AppError } from "@/lib/errors";
import type { AccountState } from "@/lib/forms/states";
import { getServerSupabase } from "@/lib/supabase/server";

const passwordSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password."),
    newPassword: z
      .string()
      .min(8, "Use at least 8 characters.")
      .max(72, "Use 72 characters or fewer."),
    confirmPassword: z.string().min(1, "Repeat the new password."),
  })
  .refine((value) => value.newPassword === value.confirmPassword, {
    message: "The new passwords do not match.",
    path: ["confirmPassword"],
  });

/** Change the signed-in admin's own password, after checking the current one. */
export async function changePasswordAction(
  _previous: AccountState,
  formData: FormData,
): Promise<AccountState> {
  const session = await getAdminSession();
  if (!session.ok) return { error: session.error.message, notice: null, fields: {} };

  const parsed = passwordSchema.safeParse({
    currentPassword: formData.get("currentPassword"),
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

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    return {
      error:
        "The app is not connected to its database yet. NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are missing.",
      notice: null,
      fields: {},
    };
  }

  try {
    // A throwaway client verifies the current password without touching the
    // session cookies, so a wrong guess cannot sign the admin out.
    const verifier = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });

    const { error: verifyError } = await verifier.auth.signInWithPassword({
      email: session.data.email,
      password: parsed.data.currentPassword,
    });

    if (verifyError) {
      return {
        error: "The current password is not correct.",
        notice: null,
        fields: { currentPassword: "The current password is not correct." },
      };
    }

    const supabase = await getServerSupabase();
    if (!supabase) throw new AppError("CRM_CONFIG_MISSING");

    const { error } = await supabase.auth.updateUser({ password: parsed.data.newPassword });
    if (error) {
      return {
        error: `The password was not changed. ${error.message} (${error.code ?? "no code"})`,
        notice: null,
        fields: {},
      };
    }

    return {
      error: null,
      notice: "Password changed. Use the new password the next time you sign in.",
      fields: {},
    };
  } catch (cause) {
    return {
      error: cause instanceof AppError ? cause.message : "The password was not changed.",
      notice: null,
      fields: {},
    };
  }
}

export type TwoFactorStart = {
  error: string | null;
  factorId: string | null;
  secret: string | null;
  uri: string | null;
};

/** Enroll a TOTP factor and return the secret for the authenticator app. */
export async function startTwoFactorAction(): Promise<TwoFactorStart> {
  const session = await getAdminSession();
  if (!session.ok) {
    return { error: session.error.message, factorId: null, secret: null, uri: null };
  }

  const supabase = await getServerSupabase();
  if (!supabase) {
    return { error: "The app is not connected to its database yet.", factorId: null, secret: null, uri: null };
  }

  const listed = await supabase.auth.mfa.listFactors();
  if (listed.error) {
    return {
      error: `The current factors could not be read. ${listed.error.message}`,
      factorId: null,
      secret: null,
      uri: null,
    };
  }

  // An abandoned setup leaves an unverified factor behind; clearing it keeps a
  // retry from stacking duplicate entries in the account.
  for (const factor of listed.data.all) {
    if (factor.factor_type === "totp" && factor.status !== "verified") {
      await supabase.auth.mfa.unenroll({ factorId: factor.id });
    }
  }

  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    friendlyName: "Authenticator app",
  });

  if (error || !data) {
    return {
      error: `Two-factor setup did not start. ${error?.message ?? "No factor was returned."}`,
      factorId: null,
      secret: null,
      uri: null,
    };
  }

  return { error: null, factorId: data.id, secret: data.totp.secret, uri: data.totp.uri };
}

export async function verifyTwoFactorAction(
  factorId: string,
  code: string,
): Promise<AccountState> {
  const session = await getAdminSession();
  if (!session.ok) return { error: session.error.message, notice: null, fields: {} };

  const trimmed = code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(trimmed)) {
    return { error: "Enter the 6-digit code.", notice: null, fields: { code: "Enter the 6-digit code." } };
  }

  const supabase = await getServerSupabase();
  if (!supabase) return { error: "The app is not connected to its database yet.", notice: null, fields: {} };

  const challenge = await supabase.auth.mfa.challenge({ factorId });
  if (challenge.error || !challenge.data) {
    return {
      error: `The code could not be checked. ${challenge.error?.message ?? "No challenge was returned."}`,
      notice: null,
      fields: {},
    };
  }

  const { error } = await supabase.auth.mfa.verify({
    factorId,
    challengeId: challenge.data.id,
    code: trimmed,
  });

  if (error) {
    return { error: `The code was not accepted. ${error.message}`, notice: null, fields: {} };
  }

  revalidatePath("/admin/account/two-factor");
  return { error: null, notice: "Two-factor authentication is on.", fields: {} };
}

export async function disableTwoFactorAction(factorId: string): Promise<AccountState> {
  const session = await getAdminSession();
  if (!session.ok) return { error: session.error.message, notice: null, fields: {} };

  const supabase = await getServerSupabase();
  if (!supabase) return { error: "The app is not connected to its database yet.", notice: null, fields: {} };

  const { error } = await supabase.auth.mfa.unenroll({ factorId });
  if (error) {
    return {
      error: `Two-factor authentication was not turned off. ${error.message}`,
      notice: null,
      fields: {},
    };
  }

  revalidatePath("/admin/account/two-factor");
  return { error: null, notice: "Two-factor authentication is off.", fields: {} };
}
