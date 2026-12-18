import { AuthHeading, AuthShell } from "@/components/auth/AuthShell";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CodeForm } from "@/components/onboarding/CodeForm";
import { OnboardingExit } from "@/components/onboarding/OnboardingExit";
import { OnboardingStepper } from "@/components/onboarding/OnboardingStepper";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { readOnboardingAnswers, findTenantBySlug } from "@/lib/db/onboarding";
import { resolveOnboardingAccess } from "@/lib/onboarding-access";
import { CODE_ERRORS } from "@/lib/onboarding-flow";
import { stepperDefaults } from "@/lib/onboarding-tenant-defaults";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Onboarding" };
export const dynamic = "force-dynamic";

export default async function InvitedOnboardingPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const admin = getAdminSupabase();
  if (!admin) return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} showCode />;

  const found = await findTenantBySlug(admin, slug);
  if (!found.ok) return <ErrorBox error={found.error} showCode />;
  if (!found.data) notFound();
  const tenant = found.data;
  const closed = tenant.status !== "onboarding" && tenant.status !== "ready_for_review";

  const access = closed ? null : await resolveOnboardingAccess();
  const editable = access?.ok && access.data.tenant.id === tenant.id;

  if (editable) {
    const stored = await readOnboardingAnswers(admin, tenant.id);
    if (!stored.ok) return <ErrorBox error={stored.error} showCode />;
    return (
      <OnboardingStepper
        defaults={stepperDefaults(tenant, tenant.contact_email ?? "")}
        initialAnswers={stored.data.answers}
        initialCompletion={stored.data.completion}
        initialSubmitted={tenant.status === "ready_for_review"}
      />
    );
  }

  return (
    <AuthShell headerAction={<OnboardingExit mode="link" />}>
      <AuthHeading title={`Onboarding for ${tenant.business_name}`}>
        {closed ? CODE_ERRORS.submitted : "Enter the six-digit code from your email to open your onboarding."}
      </AuthHeading>
      {!closed && <CodeForm slug={tenant.slug} />}
    </AuthShell>
  );
}
