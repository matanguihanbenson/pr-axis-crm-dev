import "server-only";

import { AppError } from "@/lib/errors";
import { getMetaApp } from "@/lib/oauth/apps";
import type { OAuthTokens, ProviderAdapter, ProviderIdentity } from "./adapter";

/**
 * WhatsApp Business connection. Embedded Signup is not a plain OAuth redirect:
 * Meta returns an exchangeable code plus the business account id and phone
 * number id through its own session events, and this adapter exchanges the code
 * server-side. The manual option takes a permanent token and the phone number
 * id from Meta Business Suite.
 */

const GRAPH_VERSION = "v21.0";
const GRAPH = `https://graph.facebook.com/${GRAPH_VERSION}`;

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

async function identityFor(phoneNumberId: string, accessToken: string): Promise<ProviderIdentity> {
  if (!phoneNumberId) {
    throw new AppError("CRM_VALIDATION_FAILED", {
      detail: { provider: "whatsapp", reason: "The connection has no phone number id." },
    });
  }
  const result = await readJson(
    `${GRAPH}/${phoneNumberId}?fields=verified_name,display_phone_number`,
    accessToken,
  );
  if (!result.ok) {
    throw new AppError("CRM_VALIDATION_FAILED", {
      detail: { provider: "whatsapp", httpStatus: result.status, providerError: result.body },
    });
  }
  const name =
    typeof result.body.verified_name === "string" && result.body.verified_name
      ? result.body.verified_name
      : typeof result.body.display_phone_number === "string"
        ? result.body.display_phone_number
        : phoneNumberId;
  return { accountId: phoneNumberId, label: name };
}

export const whatsappOAuthAdapter: ProviderAdapter = {
  slug: "whatsapp",
  // No buildAuthUrl: Embedded Signup runs on the page through Meta's SDK.
  exchangeEmbeddedSignup: async ({ code, phoneNumberId, wabaId }) => {
    const app = await getMetaApp();
    if (!app) {
      throw new AppError("CRM_CONFIG_MISSING", {
        detail: {
          missing: ["meta_app_id", "meta_app_secret"],
          fix: "Add the Meta app in System, Settings, Provider apps.",
        },
      });
    }

    const url = new URL(`${GRAPH}/oauth/access_token`);
    url.searchParams.set("client_id", app.clientId);
    url.searchParams.set("client_secret", app.clientSecret);
    url.searchParams.set("code", code ?? "");

    const response = await fetch(url);
    const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    const accessToken = typeof payload.access_token === "string" ? payload.access_token : "";
    if (!response.ok || !accessToken) {
      throw new AppError("CRM_VALIDATION_FAILED", {
        detail: { provider: "whatsapp", httpStatus: response.status, providerError: payload },
      });
    }

    return {
      accessToken,
      refreshToken: null,
      expiresAt:
        typeof payload.expires_in === "number"
          ? new Date(Date.now() + payload.expires_in * 1000).toISOString()
          : null,
      scopes: [],
      extra: { phoneNumberId: phoneNumberId ?? "", wabaId: wabaId ?? "" },
    };
  },
  fetchIdentity: async (tokens) =>
    identityFor(tokens.extra.phoneNumberId ?? "", tokens.accessToken),
  revoke: async (tokens) => {
    if (!tokens.extra.wabaId) return;
    await fetch(
      `${GRAPH}/${tokens.extra.wabaId}/subscribed_apps?access_token=${encodeURIComponent(tokens.accessToken)}`,
      { method: "DELETE" },
    );
  },
  test: async (tokens) => {
    await identityFor(tokens.extra.phoneNumberId ?? "", tokens.accessToken);
  },
  validateManual: (fields) => {
    if (!(fields.accessToken ?? "").trim()) {
      throw new AppError("CRM_VALIDATION_FAILED", {
        detail: { field: "accessToken", reason: "A WhatsApp access token is required." },
      });
    }
    if (!/^\d+$/.test((fields.phoneNumberId ?? "").trim())) {
      throw new AppError("CRM_VALIDATION_FAILED", {
        detail: { field: "phoneNumberId", reason: "A phone number id is numeric." },
      });
    }
  },
  manualToTokens: async (fields) => {
    const accessToken = (fields.accessToken ?? "").trim();
    const phoneNumberId = (fields.phoneNumberId ?? "").trim();
    await identityFor(phoneNumberId, accessToken);
    return {
      accessToken,
      refreshToken: null,
      expiresAt: null,
      scopes: [],
      extra: { phoneNumberId },
    };
  },
};
