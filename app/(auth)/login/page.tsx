import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/AuthShell";
import { LoginForm } from "@/components/auth/LoginForm";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { AppError } from "@/lib/errors";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { ERROR_CATALOG } from "@/lib/errors/codes";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  if (!isSupabaseConfigured()) {
    return (
      <AuthShell>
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
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <LoginForm />
    </AuthShell>
  );
}
