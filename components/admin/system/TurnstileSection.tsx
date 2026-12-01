"use client";

import { useActionState, useEffect, useState } from "react";
import { saveTurnstileConfig } from "@/app/(admin)/admin/system/actions";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { useToast } from "@/components/shared/useToast";
import { EMPTY_SETTINGS_STATE } from "@/lib/forms/states";
import { toastFailed } from "@/lib/toast";

const INFO_BODY =
  "Cloudflare Turnstile protects sign-in after repeated failures. The site key is public and the secret key stays on the server. If either key is missing, the CAPTCHA is skipped so a configuration gap never blocks sign-in.";

const SITE_SOURCE = {
  settings: "Using the site key from Settings.",
  environment: "Using the site key from the server environment.",
  none: "No site key saved yet.",
} as const;

const SECRET_SOURCE = {
  settings: "A secret is saved in Settings. Leave this empty to keep it.",
  environment: "Using the secret from the server environment.",
  none: "No secret saved yet.",
} as const;

export function TurnstileSection({
  siteKey,
  secretLastFour,
  siteSource,
  secretSource,
}: {
  siteKey: string | null;
  secretLastFour: string | null;
  siteSource: keyof typeof SITE_SOURCE;
  secretSource: keyof typeof SECRET_SOURCE;
}) {
  const [state, formAction, pending] = useActionState(
    saveTurnstileConfig,
    EMPTY_SETTINGS_STATE,
  );
  const [secretValue, setSecretValue] = useState("");
  const { show } = useToast();

  useEffect(() => {
    if (state.error) {
      show(toastFailed("save the Turnstile keys", state.error));
    } else if (state.notice) {
      setSecretValue("");
      show({ type: "success", title: state.notice });
    }
  }, [state, show]);

  return (
    <Card>
      <CardHeader
        title="Turnstile CAPTCHA"
        description="The Cloudflare widget shown after three failed sign-ins for one email."
        action={
          <InfoPopover
            title="Turnstile CAPTCHA"
            label="Turnstile CAPTCHA"
            body={INFO_BODY}
            align="end"
          />
        }
      />
      <CardBody className="space-y-3 border-t border-hairline pt-4">
        <form action={formAction} className="space-y-3">
          <Input
            label="Site key"
            id="turnstile-site-key"
            name="siteKey"
            defaultValue={siteKey ?? ""}
            placeholder="0x4AAAAAAA..."
            maxLength={256}
            hint={SITE_SOURCE[siteSource]}
          />
          <Input
            label="Secret key"
            id="turnstile-secret-key"
            name="secretKey"
            type="password"
            autoComplete="off"
            value={secretValue}
            onChange={(event) => setSecretValue(event.target.value)}
            maxLength={512}
            placeholder={
              secretLastFour ? `Saved, ending ${secretLastFour}` : "Paste the secret key"
            }
            hint={SECRET_SOURCE[secretSource]}
          />
          <p className="text-xs text-muted">
            The CAPTCHA is skipped while either key is missing. A saved pair applies to the next
            sign-in without a redeploy.
          </p>
          {state.error ? (
            <p role="alert" className="text-xs text-danger">
              {state.error}
            </p>
          ) : null}
          {state.notice ? <p className="text-xs text-ok">{state.notice}</p> : null}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button type="submit" size="sm" variant="primary" disabled={pending}>
              {pending ? "Saving" : "Save keys"}
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}
