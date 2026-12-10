import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { OnboardingStepper } from "@/components/onboarding/OnboardingStepper";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";
import { hasVerifiedSignupEmail, readOnboardingAnswers } from "@/lib/db/onboarding";
import { resolveSessionOnboardingAccess } from "@/lib/onboarding-access";
import { stepperDefaults } from "@/lib/onboarding-tenant-defaults";

export const metadata: Metadata = { title: "Onboarding" };
export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  const supabase = await getServerSupabase();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!user) redirect("/signup");

  const admin = getAdminSupabase();
  if (!admin) return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} showCode />;

  const access = await resolveSessionOnboardingAccess();
  if (!access.ok) {
    if (access.error.code === "CRM_UNAUTHORIZED") redirect("/dashboard");
    return <ErrorBox error={access.error} showCode />;
  }

  const { tenant } = access.data;
  const verified = await hasVerifiedSignupEmail(admin, tenant.id);
  if (!verified.ok) return <ErrorBox error={verified.error} showCode />;
  if (!verified.data) redirect("/onboarding/verify");

  const stored = await readOnboardingAnswers(admin, tenant.id);
  if (!stored.ok) return <ErrorBox error={stored.error} showCode />;

  return (
    <OnboardingStepper
      defaults={stepperDefaults(tenant, user.email ?? "")}
      initialAnswers={stored.data.answers}
      initialCompletion={stored.data.completion}
      initialSubmitted={tenant.status === "ready_for_review"}
    />
  );
}
