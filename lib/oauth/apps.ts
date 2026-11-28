import "server-only";

import {
  resolveSecretSetting,
  resolveSetting,
  type SettingSource,
} from "@/lib/db/systemSettings";

/** Provider app credentials (OAuth connect spec section 5). One per family. */
export const GOOGLE_CLIENT_ID_KEY = "google_oauth_client_id";
export const GOOGLE_CLIENT_SECRET_KEY = "google_oauth_client_secret";
export const META_APP_ID_KEY = "meta_app_id";
export const META_APP_SECRET_KEY = "meta_app_secret";
/** The Facebook Login for Business configuration used by Embedded Signup. */
export const META_LOGIN_CONFIG_ID_KEY = "meta_login_config_id";

export type AppCredentials = { clientId: string; clientSecret: string };
export type MetaApp = AppCredentials & { loginConfigId: string | null };

export type AppView = { lastFour: string | null; source: SettingSource };

export async function getGoogleApp(): Promise<AppCredentials | null> {
  const id = (await resolveSetting(GOOGLE_CLIENT_ID_KEY, "GOOGLE_OAUTH_CLIENT_ID")).value;
  const secret = (await resolveSecretSetting(GOOGLE_CLIENT_SECRET_KEY, "GOOGLE_OAUTH_CLIENT_SECRET"))
    .value;
  if (!id || !secret) return null;
  return { clientId: id, clientSecret: secret };
}

export async function getMetaApp(): Promise<MetaApp | null> {
  const id = (await resolveSetting(META_APP_ID_KEY, "META_APP_ID")).value;
  const secret = (await resolveSecretSetting(META_APP_SECRET_KEY, "META_APP_SECRET")).value;
  if (!id || !secret) return null;
  const loginConfigId = (await resolveSetting(META_LOGIN_CONFIG_ID_KEY, "META_LOGIN_CONFIG_ID"))
    .value;
  return { clientId: id, clientSecret: secret, loginConfigId };
}

export async function getGoogleAppView(): Promise<{
  clientId: string | null;
  secret: AppView;
}> {
  const id = await resolveSetting(GOOGLE_CLIENT_ID_KEY, "GOOGLE_OAUTH_CLIENT_ID");
  const secret = await resolveSecretSetting(GOOGLE_CLIENT_SECRET_KEY, "GOOGLE_OAUTH_CLIENT_SECRET");
  return {
    clientId: id.value,
    secret: { lastFour: secret.saved ? secret.saved.slice(-4) : null, source: secret.source },
  };
}

export async function getMetaAppView(): Promise<{
  clientId: string | null;
  secret: AppView;
  loginConfigId: string | null;
}> {
  const id = await resolveSetting(META_APP_ID_KEY, "META_APP_ID");
  const secret = await resolveSecretSetting(META_APP_SECRET_KEY, "META_APP_SECRET");
  const loginConfigId = await resolveSetting(META_LOGIN_CONFIG_ID_KEY, "META_LOGIN_CONFIG_ID");
  return {
    clientId: id.value,
    secret: { lastFour: secret.saved ? secret.saved.slice(-4) : null, source: secret.source },
    loginConfigId: loginConfigId.value,
  };
}
