import "server-only";

import {
  resolveSettings,
  secretLastFour,
  type SettingSource,
} from "@/lib/db/systemSettings";
import { AppError } from "@/lib/errors";
import { logHealthEvent } from "@/lib/errors/log";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const TURNSTILE_SITE_KEY = "turnstile_site_key";
export const TURNSTILE_SECRET_KEY = "turnstile_secret_key";
export const TURNSTILE_SITE_ENV = "NEXT_PUBLIC_TURNSTILE_SITE_KEY";
export const TURNSTILE_SECRET_ENV = "TURNSTILE_SECRET_KEY";
const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

const TEST_SITE_KEY = "1x00000000000000000000AA";
const TEST_SECRET_KEY = "1x0000000000000000000000000000000AA";

export type TurnstileConfig = {
  siteKey: string | null;
  secretKey: string | null;
  siteSource: SettingSource | "test";
  secretSource: SettingSource | "test";
};

export type TurnstileView = {
  siteKey: string | null;
  secretLastFour: string | null;
  siteSource: SettingSource;
  secretSource: SettingSource;
};

const NONE = { value: null, saved: null, source: "none" as const };

async function loadTurnstileKeys() {
  // One read for both keys. A corrupt or unreadable secret must fail open, so
  // the whole pair falls back to none rather than blocking sign-in.
  try {
    const values = await resolveSettings([
      { key: TURNSTILE_SITE_KEY, envName: TURNSTILE_SITE_ENV },
      { key: TURNSTILE_SECRET_KEY, envName: TURNSTILE_SECRET_ENV, secret: true },
    ]);
    return { site: values[0] ?? NONE, secret: values[1] ?? NONE };
  } catch {
    return { site: NONE, secret: NONE };
  }
}

export async function getTurnstileConfig(): Promise<TurnstileConfig> {
  const { site, secret } = await loadTurnstileKeys();

  if (!site.value && !secret.value && process.env.NODE_ENV !== "production") {
    return {
      siteKey: TEST_SITE_KEY,
      secretKey: TEST_SECRET_KEY,
      siteSource: "test",
      secretSource: "test",
    };
  }

  return {
    siteKey: site.value,
    secretKey: secret.value,
    siteSource: site.source,
    secretSource: secret.source,
  };
}

export async function getTurnstileView(): Promise<TurnstileView> {
  const { site, secret } = await loadTurnstileKeys();
  return {
    siteKey: site.value,
    secretLastFour: secretLastFour(secret.saved),
    siteSource: site.source,
    secretSource: secret.source,
  };
}

let reportedMissing = false;

/** The environment names of the keys that are missing from the pair. */
export function missingTurnstileKeys(config: TurnstileConfig): string[] {
  return [
    config.siteKey ? null : TURNSTILE_SITE_ENV,
    config.secretKey ? null : TURNSTILE_SECRET_ENV,
  ].filter((name): name is string => name !== null);
}

/**
 * A missing key pair turns the CAPTCHA off, so the app must not accept the
 * attempt. It is reported once per process, at startup and again on the first
 * attempt that finds the pair still missing.
 */
export async function reportTurnstileConfiguration(): Promise<void> {
  if (process.env.NODE_ENV !== "production") return;
  const config = await getTurnstileConfig();
  const missing = missingTurnstileKeys(config);
  if (missing.length === 0 || reportedMissing) return;
  reportedMissing = true;

  await logHealthEvent(
    getAdminSupabase(),
    new AppError("CRM_CONFIG_MISSING", {
      message:
        "The Turnstile key pair is missing, so the CAPTCHA cannot run and every sign-in is refused. Set NEXT_PUBLIC_TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY, or save both keys in System, Settings, Turnstile.",
      detail: { scope: "turnstile", missing },
    }),
    { module: "auth" },
  );
}

/**
 * A missing key pair is a refusal, never a skipped check. A present secret that
 * cannot confirm the token blocks that attempt, and the caller does not record
 * it as a password guess.
 */
export async function verifyTurnstile(token: string, ip: string): Promise<boolean> {
  const config = await getTurnstileConfig();
  if (!config.siteKey || !config.secretKey) {
    await reportTurnstileConfiguration();
    return false;
  }
  if (!token.trim()) return false;

  const body = new URLSearchParams({
    secret: config.secretKey,
    response: token,
  });
  if (ip !== "unknown") body.set("remoteip", ip);

  try {
    const response = await fetch(VERIFY_URL, {
      method: "POST",
      body,
      headers: { "content-type": "application/x-www-form-urlencoded" },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return false;
    const result = (await response.json()) as { success?: boolean };
    return result.success === true;
  } catch {
    return false;
  }
}
