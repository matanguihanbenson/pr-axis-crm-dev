import "server-only";

import {
  resolveSecretSetting,
  resolveSetting,
  secretLastFour,
  type SettingSource,
} from "@/lib/db/systemSettings";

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

async function resolveTurnstileSecret() {
  // A corrupt or unreadable secret must fail open, never block sign-in.
  return resolveSecretSetting(TURNSTILE_SECRET_KEY, TURNSTILE_SECRET_ENV).catch(() => ({
    value: null,
    saved: null,
    source: "none" as const,
  }));
}

async function loadTurnstileKeys() {
  const [site, secret] = await Promise.all([
    resolveSetting(TURNSTILE_SITE_KEY, TURNSTILE_SITE_ENV),
    resolveTurnstileSecret(),
  ]);
  return { site, secret };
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

/**
 * A missing secret is a skipped CAPTCHA, never a blocked sign-in. A present
 * secret that cannot confirm the token blocks that attempt, and the caller does
 * not record it as a password guess.
 */
export async function verifyTurnstile(token: string, ip: string): Promise<boolean> {
  const config = await getTurnstileConfig();
  // A partial or missing pair skips the CAPTCHA; it must never block sign-in.
  if (!config.siteKey || !config.secretKey) return true;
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
