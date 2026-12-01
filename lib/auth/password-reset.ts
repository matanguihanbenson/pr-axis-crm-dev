import "server-only";

export const PASSWORD_RESET_PATH = "/auth/reset";
export const PASSWORD_RESET_UPDATE_PATH = "/auth/reset/update";
export const PASSWORD_RESET_COOKIE = "crm-password-reset";
const PASSWORD_RESET_MAX_AGE = 60 * 60;
export const PASSWORD_RESET_EMAIL_SUBJECT = "Reset your pr-axis password";

/** The Supabase allowlist already contains /auth/reset; keep every issued link there. */
function appUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

export function passwordResetRedirect(): string {
  return `${appUrl()}${PASSWORD_RESET_PATH}`;
}

export function passwordResetTokenLink(tokenHash: string): string {
  return `${appUrl()}${PASSWORD_RESET_PATH}?token_hash=${encodeURIComponent(tokenHash)}`;
}

export function passwordResetEmailBody(recoveryLink: string): string {
  return [
    "Hello,",
    "",
    "An administrator sent you a link to reset your pr-axis password. Open this link to choose a new password:",
    recoveryLink,
    "",
    "The link expires in 1 hour. If you did not ask for this, ignore this email.",
    "",
    "pr-axis",
  ].join("\n");
}

export function passwordResetCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: PASSWORD_RESET_PATH,
    maxAge: PASSWORD_RESET_MAX_AGE,
  };
}
