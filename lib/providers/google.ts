import "server-only";

import { AppError } from "@/lib/errors";
import { getGoogleApp } from "@/lib/oauth/apps";
import type { OAuthTokens, ProviderAdapter, ProviderIdentity } from "./adapter";

/**
 * Google adapters, one per registry row that uses a Google account: the
 * calendar and Gmail. They share the OAuth endpoints and the identity call and
 * differ only in scope and in the read call used to test the credential.
 */

const AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo";

type GoogleTokenPayload = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
  error_description?: string;
};

function expiryFrom(expiresIn: number | undefined): string | null {
  if (!expiresIn) return null;
  return new Date(Date.now() + expiresIn * 1000).toISOString();
}

async function tokenRequest(body: Record<string, string>): Promise<OAuthTokens> {
  const app = await getGoogleApp();
  if (!app) {
    throw new AppError("CRM_CONFIG_MISSING", {
      detail: {
        missing: ["google_oauth_client_id", "google_oauth_client_secret"],
        fix: "Add the Google OAuth client in System, Settings, Provider apps.",
      },
    });
  }

  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: app.clientId,
      client_secret: app.clientSecret,
      ...body,
    }),
  });

  const payload = (await response.json().catch(() => ({}))) as GoogleTokenPayload;
  if (!response.ok || !payload.access_token) {
    throw new AppError("CRM_VALIDATION_FAILED", {
      detail: {
        provider: "google",
        httpStatus: response.status,
        providerError: payload,
      },
    });
  }

  return {
    accessToken: payload.access_token,
    refreshToken: payload.refresh_token ?? null,
    expiresAt: expiryFrom(payload.expires_in),
    scopes: (payload.scope ?? "").split(" ").filter(Boolean),
    extra: {},
  };
}

async function readJson(
  url: string,
  accessToken: string,
): Promise<{ ok: boolean; status: number; body: Record<string, unknown> }> {
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: response.ok, status: response.status, body };
}

async function fetchIdentity(tokens: OAuthTokens): Promise<ProviderIdentity> {
  const result = await readJson(USERINFO_URL, tokens.accessToken);
  if (!result.ok) {
    throw new AppError("CRM_VALIDATION_FAILED", {
      detail: { provider: "google", httpStatus: result.status, providerError: result.body },
    });
  }
  const email = typeof result.body.email === "string" ? result.body.email : null;
  const sub = typeof result.body.sub === "string" ? result.body.sub : null;
  if (!sub) {
    throw new AppError("CRM_VALIDATION_FAILED", {
      detail: { provider: "google", reason: "The identity response had no account id." },
    });
  }
  return { accountId: sub, label: email ?? sub };
}

async function revoke(tokens: OAuthTokens): Promise<void> {
  const token = tokens.refreshToken ?? tokens.accessToken;
  await fetch(`${REVOKE_URL}?token=${encodeURIComponent(token)}`, { method: "POST" });
}

function createGoogleAdapter(input: {
  slug: string;
  scopes: string[];
  testUrl: string;
}): ProviderAdapter {
  return {
    slug: input.slug,
    buildAuthUrl: async ({ state, codeChallenge, redirectUri }) => {
      const app = await getGoogleApp();
      if (!app) {
        throw new AppError("CRM_CONFIG_MISSING", {
          detail: {
            missing: ["google_oauth_client_id", "google_oauth_client_secret"],
            fix: "Add the Google OAuth client in System, Settings, Provider apps.",
          },
        });
      }
      const params = new URLSearchParams({
        client_id: app.clientId,
        redirect_uri: redirectUri,
        response_type: "code",
        scope: input.scopes.join(" "),
        state,
        code_challenge: codeChallenge,
        code_challenge_method: "S256",
        access_type: "offline",
        prompt: "consent",
        include_granted_scopes: "true",
      });
      return `${AUTHORIZE_URL}?${params.toString()}`;
    },
    exchangeCode: async ({ code, codeVerifier, redirectUri }) =>
      tokenRequest({
        code,
        code_verifier: codeVerifier,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
    fetchIdentity,
    refreshTokens: async (tokens) => {
      if (!tokens.refreshToken) {
        throw new AppError("CRM_CONNECTION_NEEDS_RECONNECT", {
          detail: { provider: input.slug, reason: "No refresh token is stored." },
        });
      }
      const next = await tokenRequest({
        refresh_token: tokens.refreshToken,
        grant_type: "refresh_token",
      });
      return { ...next, refreshToken: tokens.refreshToken, scopes: tokens.scopes };
    },
    revoke,
    test: async (tokens) => {
      const result = await readJson(input.testUrl, tokens.accessToken);
      if (!result.ok) {
        throw new AppError("CRM_VALIDATION_FAILED", {
          detail: {
            provider: input.slug,
            httpStatus: result.status,
            providerError: result.body,
          },
        });
      }
    },
    validateManual: (fields) => {
      const token = (fields.refreshToken ?? "").trim();
      if (!token.startsWith("1//")) {
        throw new AppError("CRM_VALIDATION_FAILED", {
          detail: {
            field: "refreshToken",
            reason: "A Google refresh token starts with 1//.",
          },
        });
      }
    },
    manualToTokens: async (fields) => {
      const refreshToken = (fields.refreshToken ?? "").trim();
      const next = await tokenRequest({
        refresh_token: refreshToken,
        grant_type: "refresh_token",
      });
      return { ...next, refreshToken, scopes: input.scopes };
    },
  };
}

export const googleCalendarAdapter = createGoogleAdapter({
  slug: "google",
  scopes: [
    "openid",
    "https://www.googleapis.com/auth/userinfo.email",
    "https://www.googleapis.com/auth/calendar.events",
  ],
  // A read call that proves the calendar scope works.
  testUrl: "https://www.googleapis.com/calendar/v3/users/me/calendarList?maxResults=1",
});

export const gmailAdapter = createGoogleAdapter({
  slug: "gmail",
  scopes: [
    "openid",
    "https://www.googleapis.com/auth/userinfo.email",
    "https://www.googleapis.com/auth/gmail.send",
  ],
  testUrl: "https://gmail.googleapis.com/gmail/v1/users/me/profile",
});
