import { AuthHeading, AuthShell } from "@/components/auth/AuthShell";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SignupVerifyForm } from "@/components/onboarding/SignupVerifyForm";
import { OnboardingExit } from "@/components/onboarding/OnboardingExit";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { hasVerifiedSignupEmail } from "@/lib/db/onboarding";
import { resolveSessionOnboardingAccess } from "@/lib/onboarding-access";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Verify your email" };
export const dynamic = "force-dynamic";

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string }>;
}) {
  const { sent } = await searchParams;
  const supabase = await getServerSupabase();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!user) redirect("/signup");

  const admin = getAdminSupabase();
  if (!admin) return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} showCode />;

  const access = await resolveSessionOnboardingAccess();
  if (!access.ok) redirect("/dashboard");

  const verified = await hasVerifiedSignupEmail(admin, access.data.tenant.id);
  if (!verified.ok) return <ErrorBox error={verified.error} showCode />;
  if (verified.data) redirect("/onboarding");

  return (
    <AuthShell headerAction={<OnboardingExit />}>
      <AuthHeading title="Verify your email">
        One six-digit code keeps your account safe. Then we&apos;ll ask five quick questions about
        your business.
      </AuthHeading>
      <SignupVerifyForm
        email={user.email ?? access.data.tenant.contact_email ?? ""}
        sendFailed={sent === "0"}
      />
    </AuthShell>
  );
}
