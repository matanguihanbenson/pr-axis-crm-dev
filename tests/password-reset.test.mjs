import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { NextRequest } from "next/server";

/**
 * Full recovery path against real Supabase Auth: generate a recovery token,
 * exchange it through the app route, update the password through the server
 * action, then sign in through the app action with the new password.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.log("SKIP password reset: Supabase environment is not set.");
  process.exit(0);
}

process.env.NODE_ENV = "test";
process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3000";

mock.module("server-only", () => ({}));

class CookieJar {
  values = new Map();

  getAll() {
    return [...this.values.entries()].map(([name, value]) => ({ name, value }));
  }

  get(name) {
    const value = this.values.get(name);
    return value ? { name, value } : undefined;
  }

  set(name, value) {
    this.values.set(name, value);
  }

  delete(nameOrOptions) {
    const name =
      typeof nameOrOptions === "string" ? nameOrOptions : nameOrOptions?.name;
    if (name) this.values.delete(name);
  }
}

const jar = new CookieJar();

mock.module("next/headers", () => ({
  cookies: async () => jar,
  headers: async () => {
    const headers = new Headers();
    headers.set("x-real-ip", "203.0.113.90");
    return headers;
  },
}));

class RedirectSignal extends Error {
  constructor(path) {
    super(path);
    this.path = path;
  }
}

mock.module("next/navigation", () => ({
  redirect: (path) => {
    throw new RedirectSignal(path);
  },
}));

const service = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const auth = createClient(url, anonKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const { GET: resetLink } = await import("@/app/auth/reset/route");
const { resetPasswordAction, signInAction } = await import("@/lib/auth/actions");
const { EMPTY_ACCOUNT_STATE } = await import("@/lib/forms/states");

const stamp = Date.now();
const email = `password-reset-${stamp}@example.com`;
const oldPassword = `Old-${stamp}`;
const newPassword = `New-${stamp}`;
const INITIAL_LOGIN = { error: null, notice: null, captchaRequired: false };

let userId;

function absorbResponseCookies(response) {
  for (const cookie of response.cookies.getAll()) {
    jar.set(cookie.name, cookie.value);
  }
}

beforeAll(async () => {
  const created = await service.auth.admin.createUser({
    email,
    password: oldPassword,
    email_confirm: true,
  });
  assert.equal(created.error, null, String(created.error));
  userId = created.data.user.id;
});

afterAll(async () => {
  await service
    .from("request_attempts")
    .delete()
    .eq("scope", "public-login")
    .eq("key", "203.0.113.90");
  if (userId) await service.auth.admin.deleteUser(userId);
});

test("a reset receipt without a token redirects to the expired notice", async () => {
  const response = await resetLink(
    new NextRequest("http://localhost:3000/auth/reset"),
  );
  assert.equal(response.status, 307);
  const location = new URL(response.headers.get("location"));
  assert.equal(location.pathname, "/login");
  assert.equal(location.searchParams.get("reset"), "expired");
});

test("recovery link, password update, and sign-in complete end to end", async () => {
  const generated = await service.auth.admin.generateLink({
    type: "recovery",
    email,
  });
  assert.equal(generated.error, null, String(generated.error));

  const tokenHash = generated.data.properties.hashed_token;
  const receipt = await resetLink(
    new NextRequest(
      `http://localhost:3000/auth/reset?token_hash=${encodeURIComponent(tokenHash)}`,
    ),
  );
  assert.equal(receipt.status, 307);
  assert.equal(
    new URL(receipt.headers.get("location"), "http://localhost:3000").pathname,
    "/auth/reset/update",
  );
  absorbResponseCookies(receipt);

  assert.equal(jar.get("crm-password-reset")?.value, "1");
  assert.ok(
    [...jar.values.keys()].some((name) => name.includes("-auth-token")),
    "the recovery exchange must persist a Supabase session",
  );

  const passwordForm = new FormData();
  passwordForm.set("newPassword", newPassword);
  passwordForm.set("confirmPassword", newPassword);

  try {
    await resetPasswordAction(EMPTY_ACCOUNT_STATE, passwordForm);
    assert.fail("resetPasswordAction must redirect after saving");
  } catch (cause) {
    assert.ok(cause instanceof RedirectSignal, String(cause));
    assert.equal(cause.path, "/login?reset=success");
  }
  assert.equal(jar.get("crm-password-reset"), undefined);

  const oldLogin = await auth.auth.signInWithPassword({
    email,
    password: oldPassword,
  });
  assert.ok(oldLogin.error, "the old password must no longer work");

  const loginForm = new FormData();
  loginForm.set("email", email);
  loginForm.set("password", newPassword);

  try {
    await signInAction(INITIAL_LOGIN, loginForm);
    assert.fail("signInAction must redirect after a successful sign-in");
  } catch (cause) {
    assert.ok(cause instanceof RedirectSignal, String(cause));
    assert.equal(cause.path, "/dashboard");
  }
}, 30000);
