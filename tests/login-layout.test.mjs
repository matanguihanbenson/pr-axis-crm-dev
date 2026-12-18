import { test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const shell = readFileSync("components/auth/LoginShell.tsx", "utf8");
const page = readFileSync("app/(auth)/login/page.tsx", "utf8");
const form = readFileSync("components/auth/LoginForm.tsx", "utf8");

test("login uses a two-panel shell on wide screens and one column on narrow screens", () => {
  assert.match(page, /import \{ LoginShell \} from "@\/components\/auth\/LoginShell"/);
  assert.equal((page.match(/<LoginShell>/g) ?? []).length, 2);
  assert.match(shell, /grid min-h-dvh grid-cols-1 lg:grid-cols-\[minmax\(0,1fr\)_30rem\]/);
  assert.match(shell, /lg:border-r lg:border-hairline/);
  assert.match(shell, /border-b border-hairline px-4 py-4 lg:hidden/);
  assert.match(shell, /hidden w-full max-w-xl flex-1 flex-col justify-between gap-10 px-8 py-10 lg:flex/);
  assert.match(shell, /w-full max-w-sm/);
});

test("the brand panel names PR-AXIS, gives the line and a drawn preview without an image", () => {
  assert.match(shell, /PR-AXIS/);
  assert.ok(
    shell.includes(
      "Leads, contacts, pipeline, bookings, invoices and email in one calm place.",
    ),
  );
  assert.match(shell, /<LoginPreview \/>/);
  assert.match(shell, /aria-hidden="true"/);
  assert.match(shell, /<Aperture/);
  assert.doesNotMatch(shell, /<img|\.png|\.svg|shadow-|gradient/);
  assert.doesNotMatch(shell, /<h1/);
});

test("login keeps every sign-in, reset, sign-up and Turnstile step and its wording", () => {
  assert.match(page, /getTurnstileConfig\(\)/);
  assert.match(page, /turnstile\.siteKey && turnstile\.secretKey \? turnstile\.siteKey : null/);
  assert.match(page, /startInReset=\{reset === "expired"\}/);
  assert.match(form, /signInAction/);
  assert.match(form, /requestPasswordResetAction/);
  assert.match(form, /TURNSTILE_SCRIPT = "https:\/\/challenges\.cloudflare\.com\/turnstile\/v0\/api\.js"/);
  assert.match(form, /name="cf-turnstile-response"/);
  assert.match(form, /setMode\(mode === "signin" \? "reset" : "signin"\)/);
  for (const wording of [
    "Sign in",
    "Reset your password",
    "Use the email and password pr-axis set up for you.",
    "Enter your email and we will send you a reset link.",
    "Complete the verification to continue.",
    "Forgot password?",
    "Back to sign in",
    "Send reset link",
    "Create your account",
  ]) {
    assert.ok(form.includes(wording), `missing wording: ${wording}`);
  }
});

test("login controls keep 44 px targets and the shell uses design tokens and rem units", () => {
  assert.match(form, /className="touch-target inline-flex min-h-11 items-center rounded-sm text-sm/);
  assert.match(form, /className="touch-target inline-flex min-h-11 items-center rounded-sm font-medium/);
  assert.match(shell, /rounded-card|rounded-control/);
  assert.match(shell, /min-h-dvh/);
  assert.doesNotMatch(shell, /#[0-9a-fA-F]{3,8}\b/);
  assert.doesNotMatch(shell, /\b\d+px\b/);
  assert.doesNotMatch(shell, /shadow-|gradient/);
});
