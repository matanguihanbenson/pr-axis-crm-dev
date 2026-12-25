import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthFrame } from "@/components/auth/AuthFrame";
import { SignUpForm } from "@/components/auth/SignUpForm";
import { OnboardingExit } from "@/components/onboarding/OnboardingExit";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { AppError } from "@/lib/errors";
import { getServerSupabase } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export const metadata: Metadata = { title: "Create your account" };
export const dynamic = "force-dynamic";

export default async function SignUpPage() {
  if (!isSupabaseConfigured()) {
    return (
      <AuthFrame topAction={<OnboardingExit mode="link" />}>
        <ErrorBox
          error={new AppError("CRM_CONFIG_MISSING", {
            detail: {
              missing: [
                "NEXT_PUBLIC_SUPABASE_URL",
                "NEXT_PUBLIC_SUPABASE_ANON_KEY",
                "SUPABASE_SERVICE_ROLE_KEY",
              ],
            },
          })}
          showCode
        />
      </AuthFrame>
    );
  }

  const supabase = await getServerSupabase();
  if (supabase) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) redirect("/onboarding");
  }

  return (
    <AuthFrame topAction={<OnboardingExit mode="link" />}>
      <SignUpForm />
    </AuthFrame>
  );
}
