import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { ThemePicker } from "@/components/shared/ThemePicker";
import { StatusDot } from "@/components/shared/StatusDot";
import { N8nConnectionSection } from "./N8nConnectionSection";
import { getN8nAddressView } from "@/lib/n8n/config";
import pkg from "@/package.json";

const VARS = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "N8N_WEBHOOK_BASE_URL",
  "N8N_API_KEY",
  "RESEND_API_KEY",
  "CREDENTIALS_ENCRYPTION_KEY",
  "NEXT_PUBLIC_APP_URL",
];

export async function SettingsPanel() {
  const n8n = await getN8nAddressView();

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

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Environment variables" description="Set or missing, never the value." />
          <CardBody className="space-y-2 border-t border-hairline pt-4">
            {VARS.map((name) => {
              const present = Boolean(process.env[name]);
              return (
                <div key={name} className="flex items-center justify-between gap-3">
                  <span className="font-mono text-[11px] text-muted">{name}</span>
                  <StatusDot state={present ? "healthy" : "down"} label={present ? "Set" : "Missing"} />
                </div>
              );
            })}
          </CardBody>
        </Card>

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

      <div className="mt-4">
        <N8nConnectionSection savedValue={n8n.savedValue} source={n8n.source} />
      </div>

      <div className="mt-4">
        <ThemePicker />
      </div>

      <p className="mt-4 text-xs text-muted">
        Backups are managed by Supabase on the dev and prod projects. A restore test is part of the
        Phase 9 QA gates and is not recorded on this page yet.
      </p>
    </>
  );
}
