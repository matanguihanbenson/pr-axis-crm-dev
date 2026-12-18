import type { Metadata } from "next";
import { LoginShell } from "@/components/auth/LoginShell";
import { AuthLinkNotice } from "@/components/auth/AuthLinkNotice";
import { LoginForm } from "@/components/auth/LoginForm";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { AppError } from "@/lib/errors";
import { getTurnstileConfig } from "@/lib/auth/turnstile";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { ERROR_CATALOG } from "@/lib/errors/codes";

export const metadata: Metadata = { title: "Sign in" };
export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ reset?: string | string[] }>;
}) {
  const params = await searchParams;
  const reset = typeof params.reset === "string" ? params.reset : undefined;
  if (!isSupabaseConfigured()) {
    return (
      <LoginShell>
        <ErrorBox
          error={new AppError("CRM_CONFIG_MISSING", {
            detail: {
              missing: [
                "NEXT_PUBLIC_SUPABASE_URL",
                "NEXT_PUBLIC_SUPABASE_ANON_KEY",
                "SUPABASE_SERVICE_ROLE_KEY",
              ],
              fix: ERROR_CATALOG.CRM_CONFIG_MISSING.messageAdmin,
            },
          })}
          showCode
        />
      </LoginShell>
    );
  }

  const turnstile = await getTurnstileConfig();

  return (
    <LoginShell>
      <div className="space-y-4">
        <AuthLinkNotice reset={reset} />
        <LoginForm
          turnstileSiteKey={
            turnstile.siteKey && turnstile.secretKey ? turnstile.siteKey : null
          }
          startInReset={reset === "expired"}
        />
      </div>
          </LoginShell>
    );
}
