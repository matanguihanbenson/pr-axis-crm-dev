import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { ConnectionsSection } from "@/components/shared/ConnectionsSection";
import { StatusDot } from "@/components/shared/StatusDot";
import { BackfillLinksButton } from "./BackfillLinksButton";
import { MailLimitsSection } from "./MailLimitsSection";
import { N8nConnectionSection } from "./N8nConnectionSection";
import { ProviderAppsSection } from "./ProviderAppsSection";
import { SecretKeySection } from "./SecretKeySection";
import { TurnstileSection } from "./TurnstileSection";
import {
  copyN8nWritebackKey,
  generateN8nWritebackKey,
  saveN8nWritebackKey,
  saveResendKey,
} from "@/app/(admin)/admin/system/actions";
import { getTurnstileView } from "@/lib/auth/turnstile";
import { getN8nAddressView, getN8nWritebackView } from "@/lib/n8n/config";
import { loadConnections } from "@/lib/db/connections";
import { getPlatformResendView } from "@/lib/email/resend";
import { getGoogleAppView, getMetaApp, getMetaAppView } from "@/lib/oauth/apps";
import { connectionItems } from "@/lib/providers/connection-view";
import pkg from "@/package.json";

const VARS = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "CREDENTIALS_ENCRYPTION_KEY",
];

const WRITEBACK_SOURCES = {
  settings: "Using the key from Settings.",
  environment: "Using the key from the server environment.",
  none: "Not set. n8n write-back will be rejected until a key is saved.",
} as const;

const RESEND_SOURCES = {
  settings: "Using the key from Settings.",
  environment: "Using the key from the server environment.",
  none: "Not set. Platform mail is not sent until a key is saved.",
} as const;

export async function SettingsPanel() {
  const [n8n, writeback, resend, turnstile, googleApp, metaAppView, metaApp, platformConnections] =
    await Promise.all([
      getN8nAddressView(),
      getN8nWritebackView(),
      getPlatformResendView(),
      getTurnstileView(),
      getGoogleAppView(),
      getMetaAppView(),
      getMetaApp(),
      loadConnections({ kind: "platform" }),
    ]);

  const versions = [
    ["Platform", pkg.version],
    ["Next.js", pkg.dependencies.next],
    ["React", pkg.dependencies.react],
    ["Node.js", process.version],
    ["Supabase JS", pkg.dependencies["@supabase/supabase-js"]],
    ["TypeScript", pkg.devDependencies.typescript],
  ] as const;

  return (
    <>
      <div className="mb-4 flex items-center gap-2">
        <h2 className="text-lg font-medium text-ink">Settings</h2>
        <InfoPopover
          title="Settings"
          label="Settings"
          body="The platform itself. Which environment variables are set, when the last backup ran, the deployed version, and your appearance."
        />
      </div>

      <ProviderAppsSection
        google={{
          clientId: googleApp.clientId,
          secretLastFour: googleApp.secret.lastFour,
          secretSource: googleApp.secret.source,
        }}
        meta={{
          clientId: metaAppView.clientId,
          secretLastFour: metaAppView.secret.lastFour,
          secretSource: metaAppView.secret.source,
          loginConfigId: metaAppView.loginConfigId,
        }}
      />

      <div className="mt-4">
        <ConnectionsSection
          items={connectionItems(platformConnections.views)}
          scope="platform"
          returnTo="/admin/system?tab=settings"
          canWrite
          title="Connected accounts"
          description="The platform's own accounts. Client accounts are connected by the client from their own Settings."
          metaAppId={metaApp?.clientId ?? null}
          whatsappLoginConfigId={metaApp?.loginConfigId ?? null}
        />
      </div>

      <Card className="mt-4">
        <CardHeader title="Environment variables" description="Set or missing, never the value." />
        <CardBody className="space-y-2 border-t border-hairline pt-4">
          {VARS.map((name) => {
            const present = Boolean(process.env[name]);
            return (
              <div key={name} className="flex items-center justify-between gap-3">
                <span className="font-mono text-[0.6875rem] text-muted">{name}</span>
                <StatusDot state={present ? "healthy" : "down"} label={present ? "Set" : "Missing"} />
              </div>
            );
          })}
          <p className="pt-1 text-xs text-muted">
            n8n and platform email are set in the sections above, not in env.
          </p>
        </CardBody>
      </Card>

      <div className="mt-4">
        <N8nConnectionSection savedValue={n8n.savedValue} source={n8n.source} />
      </div>

      <div className="mt-4">
        <SecretKeySection
          title="n8n write-back key"
          infoBody="n8n proves it is n8n when it writes back to the platform. The key below must match the key in the n8n workflows. Changing it here breaks write-back until the workflows are updated too."
          fieldLabel="Write-back key"
          placeholder="Paste or generate the key"
          helpText="Sent by n8n as the X-N8N-Key header on every write-back. Keep it the same in Settings and in the n8n workflows."
          sourceLines={WRITEBACK_SOURCES}
          source={writeback.source}
          savedLastFour={writeback.lastFour}
          clearTitle="Clear the write-back key?"
          clearDescription="n8n write-back will be rejected until a new key is saved."
          saveConfirmTitle="Save the write-back key?"
          saveConfirmDescription="Changing this key stops n8n write-back until the key in the n8n workflows is updated to match. Update the workflows first or immediately after saving."
          warning="Changing this key stops n8n write-back until the key in the n8n workflows is updated to match. Update the workflows first or immediately after saving."
          testEndpoint="/api/admin/n8n/test-key"
          testLabel="Test connection"
          save={saveN8nWritebackKey}
          generate={generateN8nWritebackKey}
          copy={copyN8nWritebackKey}
        />
      </div>

      <div className="mt-4">
        <SecretKeySection
          title="Platform email"
          infoBody="Mail the platform sends itself: admin notifications, client invites, and onboarding mail. Mail a client's automations send uses that client's own Resend key, not this one."
          fieldLabel="Resend API key"
          placeholder="re_..."
          helpText="The platform's own Resend key. Used only for mail the platform sends itself."
          sourceLines={RESEND_SOURCES}
          source={resend.source}
          savedLastFour={resend.lastFour}
          clearTitle="Clear the Resend key?"
          clearDescription="Platform mail will use the server environment key, or stop if none is set."
          testEndpoint="/api/admin/resend/test"
          testLabel="Send test email"
          save={saveResendKey}
        />
      </div>

      <div className="mt-4">
        <MailLimitsSection />
      </div>

      <div className="mt-4">
        <Card>
          <CardHeader
            title="Booking links"
            description="Fill the public booking address for clients created before it was written automatically. A link that is already set is never replaced."
          />
          <CardBody className="space-y-3 border-t border-hairline pt-4">
            <BackfillLinksButton />
          </CardBody>
        </Card>
      </div>

      <div className="mt-4">
        <TurnstileSection
          siteKey={turnstile.siteKey}
          secretLastFour={turnstile.secretLastFour}
          siteSource={turnstile.siteSource}
          secretSource={turnstile.secretSource}
        />
      </div>

      <p className="mt-4 text-xs text-muted">
        Backups are managed by Supabase on the dev and prod projects. A restore test is part of the
        Phase 9 QA gates and is not recorded on this page yet.
      </p>

      <div className="mt-4">
        <Card>
          <CardHeader title="Versions" description="The pins this build was made with." />
          <CardBody className="space-y-2 border-t border-hairline pt-4">
            {versions.map(([label, value]) => (
              <div key={label} className="flex items-center justify-between gap-3 text-xs">
                <span className="text-muted">{label}</span>
                <span className="font-mono text-ink">{value}</span>
              </div>
            ))}
          </CardBody>
        </Card>
      </div>
    </>
  );
}
