import { NextResponse, type NextRequest } from "next/server";
import {
  PASSWORD_RESET_COOKIE,
  PASSWORD_RESET_UPDATE_PATH,
  passwordResetCookieOptions,
} from "@/lib/auth/password-reset";
import { resolveClientIp } from "@/lib/auth/client-ip";
import { recordSignInEventSafely, resolveSignInAccountById } from "@/lib/db/sign-in-security";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const tokenHash = url.searchParams.get("token_hash");
  const code = url.searchParams.get("code");
  const failureUrl = new URL("/login?reset=expired", url.origin);

  if (!tokenHash && !code) return NextResponse.redirect(failureUrl);

  const supabase = await getServerSupabase();
  if (!supabase) return NextResponse.redirect(failureUrl);

  const { error } = tokenHash
    ? await supabase.auth.verifyOtp({ type: "recovery", token_hash: tokenHash })
    : await supabase.auth.exchangeCodeForSession(code ?? "");
  if (error) return NextResponse.redirect(failureUrl);

  // The recovery link signs the account in before the password form. Record
  // that session start the same way as the login page.
  const admin = getAdminSupabase();
  if (admin) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const account = user
      ? await resolveSignInAccountById(admin, user.id).catch(() => null)
      : null;
    if (account) {
      await recordSignInEventSafely(admin, {
        tenantId: account.tenantId,
        userId: account.userId,
        result: "signed_in",
        userAgent: request.headers.get("user-agent"),
        ip: resolveClientIp(request.headers),
      });
    }
  }

  const response = NextResponse.redirect(
    new URL(PASSWORD_RESET_UPDATE_PATH, url.origin),
  );
  response.cookies.set(PASSWORD_RESET_COOKIE, "1", passwordResetCookieOptions());
  return response;
}
