"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";

type SignupData = { phone_number_id?: string; waba_id?: string };

type FacebookSdk = {
  init: (options: Record<string, unknown>) => void;
  login: (
    callback: (response: { authResponse?: { code?: string } | null }) => void,
    options: Record<string, unknown>,
  ) => void;
};

declare global {
  interface Window {
    FB?: FacebookSdk;
    fbAsyncInit?: () => void;
  }
}

let sdkPromise: Promise<void> | null = null;

/** Meta's SDK, loaded once per page and initialized for the platform app. */
function loadSdk(appId: string, version: string): Promise<void> {
  if (window.FB) return Promise.resolve();
  if (sdkPromise) return sdkPromise;

  sdkPromise = new Promise((resolve, reject) => {
    window.fbAsyncInit = () => {
      window.FB?.init({ appId, autoLogAppEvents: true, xfbml: false, version });
      resolve();
    };
    const script = document.createElement("script");
    script.src = "https://connect.facebook.net/en_US/sdk.js";
    script.async = true;
    script.defer = true;
    script.crossOrigin = "anonymous";
    script.onerror = () => reject(new Error("Meta's sign-up script did not load."));
    document.body.appendChild(script);
  });

  return sdkPromise;
}

/**
 * WhatsApp Embedded Signup: the state is created server-side, Meta runs its own
 * flow, and the code is exchanged server-side with the phone number id the flow
 * returns.
 */
export function WhatsAppConnectButton({
  returnTo,
  scope,
  appId,
  loginConfigId,
  label,
  onError,
}: {
  returnTo: string;
  scope: "platform" | "tenant";
  appId: string | null;
  loginConfigId: string | null;
  label: string;
  onError: (message: string) => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function start() {
    if (!appId || !loginConfigId) {
      onError(
        "WhatsApp is not set up yet. Ask pr-axis to add the Meta app and the Embedded Signup configuration in Settings.",
      );
      return;
    }

    setBusy(true);
    let signup: SignupData = {};

    const onMessage = (event: MessageEvent) => {
      if (event.origin !== "https://www.facebook.com") return;
      const data = event.data as { type?: string; event?: string; data?: SignupData } | null;
      if (data?.type === "WA_EMBEDDED_SIGNUP" && data.event === "FINISH" && data.data) {
        signup = data.data;
      }
    };

    window.addEventListener("message", onMessage);

    try {
      await loadSdk(appId, "v21.0");

      const startResponse = await fetch("/api/oauth/whatsapp/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ returnTo, scope }),
      });
      const startBody = (await startResponse.json().catch(() => ({}))) as {
        state?: string;
        error?: string;
      };
      if (!startResponse.ok || !startBody.state) {
        onError(startBody.error ?? "That connection did not start. Try again.");
        return;
      }

      const code = await new Promise<string | null>((resolve) => {
        window.FB?.login(
          (response) => resolve(response.authResponse?.code ?? null),
          {
            config_id: loginConfigId,
            response_type: "code",
            override_default_response_type: true,
            extras: { feature: "whatsapp_embedded_signup", setup: {} },
          },
        );
      });

      if (!code) {
        onError("Meta did not return a connection code. Try again.");
        return;
      }

      const exchange = await fetch("/api/oauth/whatsapp/exchange", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          state: startBody.state,
          code,
          phoneNumberId: signup.phone_number_id ?? "",
          wabaId: signup.waba_id ?? "",
        }),
      });
      const exchangeBody = (await exchange.json().catch(() => ({}))) as { error?: string };
      if (!exchange.ok) {
        onError(exchangeBody.error ?? "That connection did not complete. Try again.");
        return;
      }

      router.refresh();
    } catch (cause) {
      onError(cause instanceof Error ? cause.message : "That connection did not complete.");
    } finally {
      window.removeEventListener("message", onMessage);
      setBusy(false);
    }
  }

  return (
    <Button size="sm" variant="primary" disabled={busy} onClick={() => void start()}>
      {busy ? "Connecting" : label}
    </Button>
  );
}
