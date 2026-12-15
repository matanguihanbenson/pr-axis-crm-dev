import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, MinusCircle, XCircle } from "lucide-react";
import { TestMessageForm } from "@/components/client/TestMessageForm";
import { ClientPageFailure } from "@/components/shared/ClientFailure";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/shared/EmptyState";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { getLastTestMessage } from "@/lib/db/messages";
import { getSystemSetting } from "@/lib/db/systemSettings";
import { getServerSupabase } from "@/lib/supabase/server";
import { formatRelative } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Send a test message" };

export default async function TestMessagePage() {
  const session = await getClientSession();
  if (!session.ok) return <ClientPageFailure error={session.error} />;
  const { tenant, role } = session.data;
  const globalPaused = (await getSystemSetting("mail_global_paused")) === "true";
  const supabase = await getServerSupabase();
  const last = supabase ? await getLastTestMessage(supabase, tenant.id) : null;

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

      <div className="space-y-4">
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
            <Link
              href="/support/guides/setup/send-a-test-message"
              className="inline-flex text-xs text-accent hover:underline"
            >
              Read how the test message works
            </Link>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Last test" />
          <CardBody className="border-t border-hairline">
            {last && !last.ok ? (
              <p role="alert" className="flex items-start gap-2 text-sm text-danger">
                <XCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
                The last test could not be read. Send a new one.
              </p>
            ) : last?.data ? (
              last.data.status === "sent" ? (
                <p className="flex items-start gap-2 text-sm text-ink">
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-ok" aria-hidden />
                  Sent {formatRelative(last.data.sent_at ?? last.data.created_at)}.
                </p>
              ) : (
                <p className="flex items-start gap-2 text-sm text-ink">
                  <XCircle className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
                  <span>
                    Did not send {formatRelative(last.data.sent_at ?? last.data.created_at)}.{" "}
                    {last.data.provider_error ??
                      "The message did not send, so please try again in a minute."}
                  </span>
                </p>
              )
            ) : (
              <EmptyState
                compact
                icon={MinusCircle}
                title="No test has been sent yet."
                description="Send one to your own address, and the result shows here."
              />
            )}
          </CardBody>
        </Card>
      </div>
    </>
  );
}
