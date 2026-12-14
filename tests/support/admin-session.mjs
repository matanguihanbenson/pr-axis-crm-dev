import { createClient } from "@supabase/supabase-js";

/**
 * A request client that carries a session the way the app's cookie client does.
 *
 * A bare Authorization header answers getUser and leaves getSession empty, so
 * the session guard reads a signed-in admin as revoked and redirects to the
 * login page. The guard is right to refuse that client; this one holds the
 * session in its own storage so both reads answer.
 */
export async function sessionClient({ url, anonKey, accessToken, refreshToken }) {
  const store = new Map();
  const client = createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: false,
      storage: {
        getItem: (key) => store.get(key) ?? null,
        setItem: (key, value) => void store.set(key, value),
        removeItem: (key) => void store.delete(key),
      },
    },
  });

  const { error } = await client.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
  if (error) throw error;
  return client;
}
