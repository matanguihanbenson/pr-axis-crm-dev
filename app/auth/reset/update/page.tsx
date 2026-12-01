import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/AuthShell";
import { ResetPasswordForm } from "@/components/auth/ResetPasswordForm";
import { PASSWORD_RESET_COOKIE } from "@/lib/auth/password-reset";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Choose a new password" };
export const dynamic = "force-dynamic";

export default async function ResetPasswordPage() {
  const cookieStore = await cookies();
  if (cookieStore.get(PASSWORD_RESET_COOKIE)?.value !== "1") {
    redirect("/login?reset=expired");
  }

  const supabase = await getServerSupabase();
  if (!supabase) redirect("/login?reset=expired");

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) redirect("/login?reset=expired");

  return (
    <AuthShell>
      <ResetPasswordForm email={user.email} />
    </AuthShell>
  );
}
