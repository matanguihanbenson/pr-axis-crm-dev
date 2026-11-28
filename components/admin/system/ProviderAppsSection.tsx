"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { saveProviderApp } from "@/app/(admin)/admin/system/provider-actions";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { EMPTY_SETTINGS_STATE, type SettingsState } from "@/lib/forms/states";

type AppViewProps = {
  clientId: string | null;
  secretLastFour: string | null;
  secretSource: "settings" | "environment" | "none";
};

const SOURCE_LINE = {
  settings: "A secret is saved in Settings. Enter a new one to replace it.",
  environment: "Using the secret from the server environment.",
  none: "No secret saved yet.",
} as const;

function AppForm({
  family,
  title,
  description,
  clientIdLabel,
  clientIdPlaceholder,
  view,
  withLoginConfig = false,
  loginConfigId = null,
}: {
  family: "google" | "meta";
  title: string;
  description: string;
  clientIdLabel: string;
  clientIdPlaceholder: string;
  view: AppViewProps;
  withLoginConfig?: boolean;
  loginConfigId?: string | null;
}) {
  const [state, formAction, pending] = useActionState<SettingsState, FormData>(
    saveProviderApp,
    EMPTY_SETTINGS_STATE,
  );
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);

  async function test() {
    setTesting(true);
    setTestResult(null);
    try {
      const response = await fetch("/api/admin/provider-apps/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ family }),
      });
      const body = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      setTestResult(body.ok ? "The provider accepted these credentials." : (body.error ?? "The test failed."));
    } finally {
      setTesting(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title={title}
        description={description}
        action={
          <Link
            href="/admin/system/provider-setup"
            className="text-xs text-ink underline underline-offset-2"
          >
            Setup guide
          </Link>
        }
      />
      <CardBody className="space-y-3 border-t border-hairline pt-4">
        <form action={formAction} className="space-y-3">
          <input type="hidden" name="family" value={family} />
          <Input
            label={clientIdLabel}
            id={`${family}-client-id`}
            name="clientId"
            defaultValue={view.clientId ?? ""}
            placeholder={clientIdPlaceholder}
            hint="Not a secret. It is safe to show."
          />
          <Input
            label="Client secret"
            id={`${family}-client-secret`}
            name="clientSecret"
            type="password"
            autoComplete="off"
            placeholder={view.secretLastFour ? `Saved, ending ${view.secretLastFour}` : "Paste the secret"}
            hint={SOURCE_LINE[view.secretSource]}
          />
          {withLoginConfig ? (
            <Input
              label="Embedded Signup configuration id"
              id="meta-login-config"
              name="loginConfigId"
              defaultValue={loginConfigId ?? ""}
              placeholder="1234567890"
              hint="Facebook Login for Business configuration used by WhatsApp Embedded Signup."
            />
          ) : null}
          {state.error ? (
            <p role="alert" className="text-xs text-danger">
              {state.error}
            </p>
          ) : null}
          {state.notice ? <p className="text-xs text-ok">{state.notice}</p> : null}
          <div className="flex flex-wrap items-center justify-end gap-2">
            {testResult ? <p className="mr-auto text-xs text-muted">{testResult}</p> : null}
            <Button type="button" size="sm" variant="secondary" disabled={testing} onClick={() => void test()}>
              {testing ? "Testing" : "Test credentials"}
            </Button>
            <Button type="submit" size="sm" variant="primary" disabled={pending}>
              {pending ? "Saving" : "Save app"}
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}

export function ProviderAppsSection({
  google,
  meta,
}: {
  google: AppViewProps;
  meta: AppViewProps & { loginConfigId: string | null };
}) {
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <h2 className="text-lg font-medium text-ink">Provider apps</h2>
      </div>
      <p className="max-w-2xl text-sm text-muted">
        One app per provider family, created once in the provider&apos;s console. The Connect
        buttons cannot work until these are saved.
      </p>

      <AppForm
        family="google"
        title="Google app"
        description="Covers Google Calendar and Gmail."
        clientIdLabel="Google client id"
        clientIdPlaceholder="....apps.googleusercontent.com"
        view={google}
      />

      <AppForm
        family="meta"
        title="Meta app"
        description="Covers Facebook Page and WhatsApp."
        clientIdLabel="Meta app id"
        clientIdPlaceholder="1234567890"
        view={meta}
        withLoginConfig
        loginConfigId={meta.loginConfigId}
      />
    </div>
  );
}
