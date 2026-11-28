import "server-only";

/**
 * One adapter per provider slug. A new provider is one file in lib/providers
 * plus one registry row; no module, route or component names a provider.
 */

export type OAuthTokens = {
  accessToken: string;
  refreshToken: string | null;
  /** ISO timestamp, or null when the provider issues tokens that do not expire. */
  expiresAt: string | null;
  scopes: string[];
  /** Provider ids the connection needs, such as the WhatsApp phone number id. */
  extra: Record<string, string>;
};

export type ProviderIdentity = {
  accountId: string;
  label: string;
};

export type AuthUrlInput = {
  state: string;
  codeChallenge: string;
  redirectUri: string;
};

export type ExchangeInput = {
  code: string;
  codeVerifier: string;
  redirectUri: string;
};

export type ManualInput = Record<string, string>;

export type ProviderAdapter = {
  slug: string;
  /** Redirect providers only. Embedded Signup providers omit this. */
  buildAuthUrl?: (input: AuthUrlInput) => Promise<string> | string;
  exchangeCode?: (input: ExchangeInput) => Promise<OAuthTokens>;
  /** WhatsApp Embedded Signup returns ids alongside the code. */
  exchangeEmbeddedSignup?: (input: ManualInput & { redirectUri: string }) => Promise<OAuthTokens>;
  fetchIdentity: (tokens: OAuthTokens) => Promise<ProviderIdentity>;
  refreshTokens?: (tokens: OAuthTokens) => Promise<OAuthTokens>;
  revoke?: (tokens: OAuthTokens) => Promise<void>;
  /** A real read call, never a send or a write. */
  test: (tokens: OAuthTokens) => Promise<void>;
  validateManual?: (input: ManualInput) => void;
  manualToTokens: (input: ManualInput) => Promise<OAuthTokens>;
};
