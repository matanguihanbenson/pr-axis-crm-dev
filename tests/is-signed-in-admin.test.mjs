import { mock, test } from "bun:test";
import assert from "node:assert/strict";

mock.module("server-only", () => ({}));

const tokenFor = (sessionId) =>
  [
    Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url"),
    Buffer.from(JSON.stringify({ session_id: sessionId })).toString("base64url"),
    "signature",
  ].join(".");

let sessionActive = false;

mock.module("@/lib/auth/session-security", () => ({
  isSessionActive: async () => sessionActive,
  SESSION_MAX_AGE_SECONDS: 12 * 60 * 60,
  sessionCookieOptions: () => ({}),
  sessionIdFromAccessToken: () => "session-1",
}));

mock.module("@/lib/supabase/server", () => ({
  getServerSupabase: async () => ({
    auth: {
      getUser: async () => ({ data: { user: { id: "admin-1" } } }),
      getSession: async () => ({
        data: {
          session: {
            access_token: tokenFor("session-1"),
            user: { id: "admin-1" },
          },
        },
      }),
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: { role: "praxis_admin" } }),
        }),
      }),
    }),
  }),
}));

const { isSignedInAdmin } = await import("@/lib/auth/session");

test("a revoked admin session cannot turn on test mode on the public booking page", async () => {
  sessionActive = false;
  assert.equal(await isSignedInAdmin(), false, "revoked session is not an admin");
});

test("an active admin session still passes", async () => {
  sessionActive = true;
  assert.equal(await isSignedInAdmin(), true);
});
