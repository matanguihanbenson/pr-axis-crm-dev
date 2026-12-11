import type { Metadata } from "next";
import { TestMessageForm } from "@/components/client/TestMessageForm";
import { ClientPageFailure } from "@/components/shared/ClientFailure";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { getSystemSetting } from "@/lib/db/systemSettings";

export const metadata: Metadata = { title: "Send a test message" };

export default async function TestMessagePage() {
  const session = await getClientSession();
  if (!session.ok) return <ClientPageFailure error={session.error} />;
  const { tenant, role } = session.data;
  const globalPaused = (await getSystemSetting("mail_global_paused")) === "true";

  return (
    <>
      <PageHeader
        title="Send a test message"
        backHref="/settings"
        breadcrumbs={[{ label: "Settings", href: "/settings" }, { label: "Send a test message" }]}
        info={
          <InfoPopover
            title="Send a test message"
            label="Send a test message"
            body="Send one message to your own address. It is marked as a test, so it never counts as a customer message and never appears in your inbox."
          />
        }
      />

      <Card>
        <CardHeader
          title="Test email"
          description="Check that your business name looks right before a customer sees it."
        />
        <CardBody className="space-y-4 border-t border-hairline">
          <TestMessageForm
            paused={tenant.workflows_paused || globalPaused}
            canWrite={can(role, "contacts.write")}
          />
          <p className="text-xs text-muted">
            This screen sends email. A text test needs your own sending number first.
          </p>
        </CardBody>
      </Card>
    </>
  );
}
