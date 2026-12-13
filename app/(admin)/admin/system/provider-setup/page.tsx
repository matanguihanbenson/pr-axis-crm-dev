import type { Metadata } from "next";
import Link from "next/link";
import { CopyButton } from "@/components/shared/CopyButton";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { PageHeader } from "@/components/shared/PageHeader";
import { AdminPageFailure } from "@/components/admin/AdminFailure";
import { getAdminSession } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Provider setup" };

function callbackBase(): string {
  return (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

/**
 * The in-app setup guide, written from the providers' current docs at build
 * time. It fixes what the setup must achieve and where each value lands, not the
 * console's click path.
 */
export default async function ProviderSetupPage() {
  const session = await getAdminSession();
  if (!session.ok) return <AdminPageFailure error={session.error} />;

  const base = callbackBase();

  return (
    <>
      <PageHeader
        title="Provider setup"
        description="Create each provider app once, then paste its values into System, Settings, Provider apps."
      />

      <div className="space-y-4">
        <Card>
          <CardHeader title="Google app" description="Covers Google Calendar and Gmail." />
          <CardBody className="space-y-2 border-t border-hairline pt-4 text-sm text-ink">
            <ol className="list-decimal space-y-2 pl-5">
              <li>
                Open the Google Cloud console and create or pick a project.
              </li>
              <li>Enable the Google Calendar API and the Gmail API for that project.</li>
              <li>
                Under APIs and services, Credentials, create an OAuth client of type Web
                application.
              </li>
              <li>
                Add the authorized redirect URI.
                <span className="mt-1 flex flex-wrap items-center gap-2">
                  <code className="min-w-0 break-all rounded-control border border-hairline bg-raised px-2 py-1 font-mono text-[0.6875rem] text-ink">
                    {base}/api/oauth/google/callback
                  </code>
                  <CopyButton value={`${base}/api/oauth/google/callback`} label="Copy URI" />
                </span>
              </li>
              <li>
                Copy the client id (not a secret) and the client secret into System, Settings,
                Provider apps, Google app.
              </li>
              <li>
                Configure the OAuth consent screen. Until it is verified, only test users can
                connect.
              </li>
            </ol>
            <p className="text-xs text-muted">
              Test credentials proves Google accepts the pair without exchanging a grant.
            </p>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Meta app" description="Covers Facebook Page and WhatsApp." />
          <CardBody className="space-y-2 border-t border-hairline pt-4 text-sm text-ink">
            <ol className="list-decimal space-y-2 pl-5">
              <li>Create an app at developers.facebook.com with the Business type.</li>
              <li>Add the Facebook Login and WhatsApp products.</li>
              <li>
                In Facebook Login, Settings, add the redirect URI.
                <span className="mt-1 flex flex-wrap items-center gap-2">
                  <code className="min-w-0 break-all rounded-control border border-hairline bg-raised px-2 py-1 font-mono text-[0.6875rem] text-ink">
                    {base}/api/oauth/meta/callback
                  </code>
                  <CopyButton value={`${base}/api/oauth/meta/callback`} label="Copy URI" />
                </span>
              </li>
              <li>
                Create a Facebook Login for Business configuration for WhatsApp Embedded Signup,
                and copy its configuration id.
              </li>
              <li>
                Copy the app id (not a secret), the app secret, and the configuration id into
                System, Settings, Provider apps, Meta app.
              </li>
              <li>
                Request Advanced access for whatsapp_business_messaging and
                whatsapp_business_management, complete business verification, and take a Tech
                Provider role. Until App Review passes, only people with a role on the app can
                connect.
              </li>
            </ol>
            <p className="text-xs text-muted">
              While App Review is pending the WhatsApp row stays unavailable with the reason
              &quot;Meta App Review pending&quot;. Change the row status on the Providers tab when
              approval lands.
            </p>
          </CardBody>
        </Card>

        <p className="text-xs text-muted">
          Back to{" "}
          <Link href="/admin/system?tab=settings" className="underline underline-offset-2">
            System settings
          </Link>
          .
        </p>
      </div>
    </>
  );
}
