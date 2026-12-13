import type { Metadata } from "next";
import { AdminPageFailure } from "@/components/admin/AdminFailure";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageHeader } from "@/components/shared/PageHeader";
import { getAdminSession } from "@/lib/auth/session";
import { getServerSupabase } from "@/lib/supabase/server";
import { TwoFactorPanel } from "./TwoFactorPanel";

export const metadata: Metadata = { title: "Two-factor authentication" };

export default async function TwoFactorPage() {
  const session = await getAdminSession();
  if (!session.ok) return <AdminPageFailure error={session.error} />;

  const supabase = await getServerSupabase();
  if (!supabase) return <AdminPageFailure error={{ code: "CRM_CONFIG_MISSING" }} />;

  const listed = await supabase.auth.mfa.listFactors();
  if (listed.error) {
    return (
      <AdminPageFailure
        error={{
          code: "CRM_UNAUTHORIZED",
          message: `Your two-factor factors could not be read. ${listed.error.message}`,
        }}
      />
    );
  }

  const factors = listed.data.totp
    .filter((factor) => factor.status === "verified")
    .map((factor) => ({ id: factor.id, friendlyName: factor.friendly_name ?? "Authenticator app" }));

  return (
    <>
      <PageHeader
        title="Two-factor authentication"
        description="A second step at sign-in, from an authenticator app."
        info={
          <InfoPopover
            title="Two-factor authentication"
            label="Two-factor authentication"
            body="Two-factor is required for the admin account. The key is shown once while you set it up, then never again."
          />
        }
      />

      <Card>
        <CardHeader
          title="Status"
          description="Turn it on with an authenticator app, or turn it off here."
        />
        <CardBody className="border-t border-hairline pt-4">
          <TwoFactorPanel factors={factors} />
        </CardBody>
      </Card>
    </>
  );
}
