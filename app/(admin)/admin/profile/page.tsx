import type { Metadata } from "next";
import { Badge } from "@/components/ui/Badge";
import { AdminPageFailure } from "@/components/admin/AdminFailure";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageHeader } from "@/components/shared/PageHeader";
import { getAdminSession } from "@/lib/auth/session";
import { ProfileForm } from "./ProfileForm";

export const metadata: Metadata = { title: "Profile" };

export default async function AdminProfilePage() {
  const session = await getAdminSession();
  if (!session.ok) return <AdminPageFailure error={session.error} />;

  const { profile, email } = session.data;

  return (
    <>
      <PageHeader
        title="Profile"
        description="Your name, email, and role in the admin app."
        info={
          <InfoPopover
            title="Profile"
            label="Profile"
            body="Your name is what the app shows for you. Your email is the account you sign in with, and your role decides which app you can open."
          />
        }
      />

      <Card>
        <CardHeader title="Your account" description="Change your name here. Your email and role are fixed." />
        <CardBody className="space-y-4 border-t border-hairline pt-4">
          <ProfileForm fullName={profile.full_name ?? ""} />
          <div className="grid gap-3 border-t border-hairline pt-4 text-sm sm:grid-cols-2">
            <div>
              <p className="text-xs text-muted">Email</p>
              <p className="mt-0.5 text-ink">{email}</p>
            </div>
            <div>
              <p className="text-xs text-muted">Role</p>
              <p className="mt-0.5">
                <Badge tone="ok">{profile.role}</Badge>
              </p>
            </div>
          </div>
        </CardBody>
      </Card>
    </>
  );
}
