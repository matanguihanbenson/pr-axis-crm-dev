import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ChevronLeft, Plug } from "lucide-react";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageHeader } from "@/components/shared/PageHeader";
import { ClientPageFailure } from "@/components/shared/ClientFailure";
import { ConnectionCheckButton } from "@/components/client/settings/ConnectionCheckButton";
import { SendTestEmailButton } from "@/components/client/settings/SendTestEmailButton";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { getClientSession } from "@/lib/auth/session";
import { WebsiteFormCard } from "@/components/client/WebsiteFormCard";
import { WebhooksCard } from "@/components/client/settings/WebhooksCard";
import { readConnections, readIntegrationChecks } from "@/lib/db/integration-checks";
import { listTenantWebhookEndpoints } from "@/lib/db/webhooks";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getWebsiteFormToken, readWebsiteFormPageName } from "@/lib/db/website-form";
import { getServerSupabase } from "@/lib/supabase/server";
import { websiteFormLink } from "@/lib/website-form";
import {
  CONNECTION_CHECK_COPY,
  UNTESTABLE_CONNECTIONS,
  connectionBadge,
  lastCheckedLine,
  readinessLine,
} from "@/lib/integration-checks";

export const metadata: Metadata = { title: "Integrations" };

export default async function IntegrationsPage() {
  const session = await getClientSession();
  if (!session.ok) return <ClientPageFailure error={session.error} />;
  if (session.data.role !== "client_admin") notFound();

  const [rows, supabase] = await Promise.all([readConnections(), getServerSupabase()]);
  const line = readinessLine(rows);
  const admin = getAdminSupabase();
  const endpoints = admin
    ? await listTenantWebhookEndpoints(admin, session.data.tenant.id)
    : { ok: false as const };
  const checks = await readIntegrationChecks(admin, session.data.tenant.id);
  const timezone = session.data.tenant.timezone ?? "Asia/Manila";
  const webhookRows = endpoints.ok ? endpoints.data : [];
  const formToken = supabase
    ? await getWebsiteFormToken(supabase, session.data.tenant.id)
    : null;
  const formLink = formToken?.ok && formToken.data ? websiteFormLink(formToken.data) : null;
  const pageName = supabase
    ? await readWebsiteFormPageName(supabase, session.data.tenant.id)
    : null;

  return (
    <>
      <PageHeader
        title="Integrations"
        description="Which connections work, and which one still needs a key."
        info={
          <InfoPopover
            title="Integrations"
            label="Integrations"
            body="Each row names one connection and says whether its key is in place. Connected means the key exists. Test connection makes one read-only call to the provider and says plainly whether the key works. Nothing is sent, charged or written by that test. A failed test changes the badge to Needs a check until a test passes, and the quiet line under the row shows when the connection was last checked in your business time. Use the action to open the settings or the help page for that connection."
          />
        }
        actions={
          <Button
            href="/settings?tab=connections"
            variant="secondary"
            icon={<ChevronLeft className="size-4" aria-hidden />}
          >
            Back to Settings
          </Button>
        }
      />

      <Card>
        <CardHeader
          title="Connections ready"
          description={line}
          icon={<Plug className="size-4" aria-hidden />}
        />
        <CardBody flush className="border-t border-hairline">
          {rows.length === 0 ? (
            <p className="p-4 text-sm text-muted">{line}</p>
          ) : (
            <ul className="divide-y divide-hairline">
              {rows.map((row) => {
                const last = checks.get(row.id) ?? null;
                const badge = connectionBadge(row, last);
                const testable = !UNTESTABLE_CONNECTIONS.includes(row.id);
                return (
                  <li
                    key={row.id}
                    className="flex flex-wrap items-start justify-between gap-3 p-4"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-sm font-semibold text-ink">{row.name}</h2>
                        <Badge tone={badge.tone}>{badge.label}</Badge>
                      </div>
                      <p className="text-xs wrap-anywhere text-muted">{row.does}</p>
                      {badge.line ? (
                        <p className="text-xs wrap-anywhere text-muted">{badge.line}</p>
                      ) : null}
                      {last ? (
                        <p className="text-xs text-muted">
                          {lastCheckedLine(last.checkedAt, timezone)}
                          {last.ok ? "" : ` ${last.message ?? ""}`.trimEnd()}
                        </p>
                      ) : null}
                      {row.ready && !testable ? (
                        <p className="text-xs wrap-anywhere text-muted">
                          {CONNECTION_CHECK_COPY.unsupported}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex min-w-0 flex-col items-start gap-2 sm:items-end">
                      <Button
                        href={row.actionHref}
                        size="sm"
                        variant={row.ready ? "secondary" : "primary"}
                        className="touch-target min-h-11"
                      >
                        {row.ready ? "Manage" : "Set it up"}
                      </Button>
                      {row.ready && testable ? (
                        <ConnectionCheckButton connection={row.id} />
                      ) : null}
                      {row.id === "email" ? <SendTestEmailButton /> : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardBody>
      </Card>

      <div className="mt-3">
        <WebsiteFormCard
          link={formLink}
          pageName={pageName?.ok ? pageName.data : null}
          businessLinkName={session.data.tenant.slug}
        />
      </div>

      <div className="mt-3">
        <WebhooksCard endpoints={webhookRows} />
      </div>
    </>
  );
}
