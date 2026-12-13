import type { Metadata } from "next";
import { KeyRound } from "lucide-react";
import { AdminPageFailure } from "@/components/admin/AdminFailure";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageHeader } from "@/components/shared/PageHeader";
import { getAdminSession } from "@/lib/auth/session";
import { PasswordForm } from "./PasswordForm";

export const metadata: Metadata = { title: "Change password" };

export default async function ChangePasswordPage() {
  const session = await getAdminSession();
  if (!session.ok) return <AdminPageFailure error={session.error} />;

  return (
    <>
      <PageHeader
        title="Change password"
        description="Enter your current password, then choose a new one."
        info={
          <InfoPopover
            title="Change password"
            label="Change password"
            body="Your current password is checked before anything changes. The new password is stored by Supabase Auth, never by the app."
          />
        }
      />

      <Card>
        <CardHeader
          title="Password"
          description="You stay signed in on this device after the change."
        />
        <CardBody className="border-t border-hairline pt-4">
          <PasswordForm />
        </CardBody>
      </Card>

      <p className="mt-4 flex items-center gap-1.5 text-xs text-muted">
        <KeyRound className="size-3.5" aria-hidden />
        Forgotten it? Sign out and use Forgot password on the login screen.
      </p>
    </>
  );
}
