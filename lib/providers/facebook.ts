import "server-only";

import { AppError } from "@/lib/errors";
import { getMetaApp } from "@/lib/oauth/apps";
import type { OAuthTokens, ProviderAdapter, ProviderIdentity } from "./adapter";

/** Facebook Page connection over the Meta Graph API, pinned at v21.0. */

const GRAPH_VERSION = "v21.0";
const GRAPH = `https://graph.facebook.com/${GRAPH_VERSION}`;

function requireApp(app: Awaited<ReturnType<typeof getMetaApp>>) {
  if (!app) {
    throw new AppError("CRM_CONFIG_MISSING", {
      detail: {
        missing: ["meta_app_id", "meta_app_secret"],
        fix: "Add the Meta app in System, Settings, Provider apps.",
      },
    });
  }
  return app;
}

async function readJson(
  url: string,
  accessToken: string,
): Promise<{ ok: boolean; status: number; body: Record<string, unknown> }> {
  const response = await fetch(`${url}${url.includes("?") ? "&" : "?"}access_token=${encodeURIComponent(accessToken)}`);
  const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: response.ok, status: response.status, body };
}

function toTokens(payload: Record<string, unknown>, page: { id: string; name: string } | null): OAuthTokens {
  const accessToken = typeof payload.access_token === "string" ? payload.access_token : "";
  if (!accessToken) {
    throw new AppError("CRM_VALIDATION_FAILED", {
      detail: { provider: "facebook", providerError: payload },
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
    extra: page ? { pageId: page.id, pageName: page.name } : {},
  };
}

async function pageForUser(userToken: string): Promise<{ id: string; name: string; access_token: string }> {
  const result = await readJson(`${GRAPH}/me/accounts?fields=id,name,access_token`, userToken);
  if (!result.ok) {
    throw new AppError("CRM_VALIDATION_FAILED", {
      detail: { provider: "facebook", httpStatus: result.status, providerError: result.body },
    });
  }
  const pages = (result.body.data as Array<{ id?: string; name?: string; access_token?: string }>) ?? [];
  const page = pages.find((row) => row.id && row.access_token);
  if (!page?.id || !page.access_token) {
    throw new AppError("CRM_VALIDATION_FAILED", {
      detail: {
        provider: "facebook",
        reason: "No Facebook page was returned. Check that the account manages a page and granted the page scopes.",
      },
    });
  }
  return { id: page.id, name: page.name ?? page.id, access_token: page.access_token };
}

async function fetchIdentity(tokens: OAuthTokens): Promise<ProviderIdentity> {
  const pageId = tokens.extra.pageId;
  if (!pageId) {
    throw new AppError("CRM_VALIDATION_FAILED", {
      detail: { provider: "facebook", reason: "The connection has no page id." },
    });
  }
  const result = await readJson(`${GRAPH}/${pageId}?fields=id,name`, tokens.accessToken);
  if (!result.ok) {
    throw new AppError("CRM_VALIDATION_FAILED", {
      detail: { provider: "facebook", httpStatus: result.status, providerError: result.body },
    });
  }
  return {
    accountId: pageId,
    label: typeof result.body.name === "string" ? result.body.name : pageId,
  };
}

export const facebookAdapter: ProviderAdapter = {
  slug: "facebook",
  buildAuthUrl: async ({ state, codeChallenge, redirectUri }) => {
    const app = requireApp(await getMetaApp());
    const params = new URLSearchParams({
      client_id: app.clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      state,
      code_challenge: codeChallenge,
      code_challenge_method: "S256",
      scope: "pages_show_list,pages_read_engagement,pages_messaging",
    });
    return `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth?${params.toString()}`;
  },
  exchangeCode: async ({ code, redirectUri }) => {
    const app = requireApp(await getMetaApp());
    const url = new URL(`${GRAPH}/oauth/access_token`);
    url.searchParams.set("client_id", app.clientId);
    url.searchParams.set("client_secret", app.clientSecret);
    url.searchParams.set("redirect_uri", redirectUri);
    url.searchParams.set("code", code);

    const response = await fetch(url);
    const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    if (!response.ok) {
      throw new AppError("CRM_VALIDATION_FAILED", {
        detail: { provider: "facebook", httpStatus: response.status, providerError: payload },
      });
    }

    const userToken = typeof payload.access_token === "string" ? payload.access_token : "";
    const page = await pageForUser(userToken);
    return toTokens({ access_token: page.access_token }, page);
  },
  fetchIdentity,
  refreshTokens: async (tokens) => {
    // Page tokens from a long-lived user token do not expire; a short-lived
    // one is exchanged once here when the provider asks for it.
    const app = requireApp(await getMetaApp());
    const url = new URL(`${GRAPH}/oauth/access_token`);
    url.searchParams.set("grant_type", "fb_exchange_token");
    url.searchParams.set("client_id", app.clientId);
    url.searchParams.set("client_secret", app.clientSecret);
    url.searchParams.set("fb_exchange_token", tokens.accessToken);
    const response = await fetch(url);
    const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    if (!response.ok) {
      throw new AppError("CRM_CONNECTION_NEEDS_RECONNECT", {
        detail: { provider: "facebook", httpStatus: response.status, providerError: payload },
      });
    }
    return toTokens(payload, {
      id: tokens.extra.pageId ?? "",
      name: tokens.extra.pageName ?? "",
    });
  },
  revoke: async (tokens) => {
    await fetch(
      `${GRAPH}/me/permissions?access_token=${encodeURIComponent(tokens.accessToken)}`,
      { method: "DELETE" },
    );
  },
  test: async (tokens) => {
    await fetchIdentity(tokens);
  },
  validateManual: (fields) => {
    const pageId = (fields.pageId ?? "").trim();
    if (!/^\d+$/.test(pageId)) {
      throw new AppError("CRM_VALIDATION_FAILED", {
        detail: { field: "pageId", reason: "A Facebook page id is numeric." },
      });
    }
    if (!(fields.accessToken ?? "").trim()) {
      throw new AppError("CRM_VALIDATION_FAILED", {
        detail: { field: "accessToken", reason: "A page access token is required." },
      });
    }
  },
  manualToTokens: async (fields) => {
    const pageId = (fields.pageId ?? "").trim();
    const accessToken = (fields.accessToken ?? "").trim();
    const result = await readJson(`${GRAPH}/${pageId}?fields=id,name`, accessToken);
    if (!result.ok) {
      throw new AppError("CRM_VALIDATION_FAILED", {
        detail: { provider: "facebook", httpStatus: result.status, providerError: result.body },
      });
    }
    return {
      accessToken,
      refreshToken: null,
      expiresAt: null,
      scopes: [],
      extra: {
        pageId,
        pageName: typeof result.body.name === "string" ? result.body.name : pageId,
      },
    };
  },
};
