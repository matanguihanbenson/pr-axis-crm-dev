import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SignupVerifyForm } from "@/components/onboarding/SignupVerifyForm";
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
    <main className="mx-auto w-full max-w-[40rem] px-4 py-12 sm:px-6">
      <section className="rounded-card border border-hairline bg-surface p-6 sm:p-8">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">Verify your email</h1>
        {sent === "0" ? (
          <p
            role="alert"
            className="mt-4 rounded-control border border-danger/30 bg-danger/10 px-3 py-2.5 text-sm text-danger"
          >
            The code could not be sent. Check the platform email settings, then use Send a new code.
          </p>
        ) : null}
        <p className="mt-2 mb-6 text-sm text-muted">
          One code, then we will set up your business. This keeps someone else from using your email.
        </p>
        <SignupVerifyForm email={user.email ?? access.data.tenant.contact_email ?? ""} />
      </section>
    </main>
  );
}
