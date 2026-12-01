import { NextResponse, type NextRequest } from "next/server";
import {
  PASSWORD_RESET_COOKIE,
  PASSWORD_RESET_UPDATE_PATH,
  passwordResetCookieOptions,
} from "@/lib/auth/password-reset";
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

  const response = NextResponse.redirect(
    new URL(PASSWORD_RESET_UPDATE_PATH, url.origin),
  );
  response.cookies.set(PASSWORD_RESET_COOKIE, "1", passwordResetCookieOptions());
  return response;
}
