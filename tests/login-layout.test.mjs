import { test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const frame = readFileSync("components/auth/AuthFrame.tsx", "utf8");
const loginPage = readFileSync("app/(auth)/login/page.tsx", "utf8");
const signupPage = readFileSync("app/signup/page.tsx", "utf8");
const loginForm = readFileSync("components/auth/LoginForm.tsx", "utf8");
const signUpForm = readFileSync("components/auth/SignUpForm.tsx", "utf8");
const onboardingExit = readFileSync("components/onboarding/OnboardingExit.tsx", "utf8");
const onboardingFlow = readFileSync("lib/onboarding-flow.ts", "utf8");
const loginActions = readFileSync("lib/auth/actions.ts", "utf8");
const signupActions = readFileSync("app/signup/actions.ts", "utf8");
const globals = readFileSync("app/globals.css", "utf8");

test("sign-in and sign-up share one two-panel auth frame with one main", () => {
  assert.match(loginPage, /import \{ AuthFrame \} from "@\/components\/auth\/AuthFrame"/);
  assert.equal((loginPage.match(/<AuthFrame>/g) ?? []).length, 2);
  assert.match(signupPage, /import \{ AuthFrame \} from "@\/components\/auth\/AuthFrame"/);
  assert.equal((signupPage.match(/<AuthFrame topAction=\{<OnboardingExit mode="link" \/>\}>/g) ?? []).length, 2);

  assert.ok(frame.includes("grid min-h-dvh grid-cols-1 grid-rows-[auto_minmax(0,1fr)]"));
  assert.ok(frame.includes("lg:grid-cols-[minmax(0,1fr)_30rem] lg:grid-rows-1"));
  assert.ok(frame.includes("border-r border-hairline bg-bg lg:flex"));
  assert.ok(frame.includes("border-b border-hairline bg-bg px-4 py-4 lg:hidden"));
  assert.ok(frame.includes("w-full max-w-sm"));

  assert.equal((frame.match(/<main\b/g) ?? []).length, 1);
  assert.doesNotMatch(loginForm, /<main\b/);
  assert.doesNotMatch(signUpForm, /<main\b/);
  assert.equal((frame.match(/<h1\b/g) ?? []).length, 0);
});

test("the brand panel names PR-AXIS, gives the line and draws the workspace scene in CSS", () => {
  assert.match(frame, />\s*PR-AXIS\s*</);
  assert.ok(
    frame.includes(
      "Leads, contacts, pipeline, bookings, invoices and email in one calm place.",
    ),
  );
  assert.match(frame, /<WorkspacePreview \/>/);
  assert.match(frame, /<AxisBackdrop \/>/);
  assert.match(frame, /<AxisBackdrop compact \/>/);
  assert.match(frame, /aria-hidden="true"/);
  assert.match(frame, /<Aperture/);
  assert.doesNotMatch(frame, /<img|\.png|\.svg|shadow-|gradient/);

  const animated = frame.match(/[\w:-]*animate-[\w-]+/g) ?? [];
  assert.ok(animated.length > 0, "the workspace scene has one quiet accent signal");
  assert.ok(
    animated.every((name) => name.startsWith("motion-safe:")),
    `every animation must be motion-safe: ${animated.join(", ")}`,
  );
  assert.match(globals, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(globals, /animation-duration:\s*0\.01ms\s*!important/);
});

test("both screens keep every label, form control and first-field focus", () => {
  for (const label of ['label="Email"', 'label="Password"', "hasAutoFocus"]) {
    assert.ok(loginForm.includes(label), `login form missing ${label}`);
  }
  for (const label of [
    'label="Email"',
    'label="Password"',
    'label="Confirm password"',
    "hasAutoFocus",
  ]) {
    assert.ok(signUpForm.includes(label), `sign-up form missing ${label}`);
  }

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
    assert.ok(loginForm.includes(wording), `missing login wording: ${wording}`);
  }
  for (const wording of [
    "Create your account",
    "Start with your email and a password. Next we&apos;ll send a short code",
    "questions about your business.",
    "About 3 minutes. You can leave any time and sign in again to pick up where you left off.",
    "Create account",
  ]) {
    assert.ok(signUpForm.includes(wording), `missing sign-up wording: ${wording}`);
  }

  assert.match(loginForm, /<form action=\{mode === "signin" \? signIn : reset\}/);
  assert.match(signUpForm, /<form action=\{formAction\}/);
  assert.match(loginForm, /type="submit"/);
  assert.match(signUpForm, /type="submit"/);
  assert.match(loginForm, /hasAutoFocus/);
  assert.match(signUpForm, /hasAutoFocus/);
});

test("the two links between sign in and sign up stay wired and 44 px tall", () => {
  assert.match(loginForm, /href="\/signup"/);
  assert.ok(loginForm.includes("Create your account"));
  assert.match(
    loginForm,
    /className="touch-target inline-flex min-h-11 items-center rounded-sm font-medium/,
  );

  assert.match(signupPage, /<AuthFrame topAction=\{<OnboardingExit mode="link" \/>\}>/);
  assert.match(onboardingExit, /href="\/login"/);
  assert.match(onboardingExit, /ONBOARDING_EXIT\.signInInstead/);
  assert.match(onboardingExit, />\s*Back\s*</);
  assert.ok(onboardingFlow.includes('signInInstead: "Sign in instead"'));
  assert.ok(
    onboardingExit.includes(
      "inline-flex min-h-11 items-center justify-center rounded-control px-2.5",
    ),
  );
  assert.match(onboardingExit, /className=\{BACK_CLASS\}/);
  assert.match(onboardingExit, /min-h-11 min-w-11/);
});

test("every sign-in and sign-up error line and announcement stays in place", () => {
  for (const line of [
    "Enter your email and password.",
    "Email or password is incorrect.",
    "Enter your email first, then choose Forgot password.",
    "If that email has an account, a reset link is on its way.",
  ]) {
    assert.ok(loginActions.includes(line), `missing login error line: ${line}`);
  }
  for (const line of [
    "Enter your email.",
    "Enter a valid email address.",
    "Enter the password again.",
    "The passwords do not match.",
    "Your account was created, but the app could not start a session. Sign in to continue.",
    "Your account was created, but signing in failed. Sign in to continue.",
    "Sign-up is unavailable right now. Try again in a few minutes.",
  ]) {
    assert.ok(signupActions.includes(line), `missing signup error line: ${line}`);
  }

  assert.match(loginForm, /state\.error \? \([\s\S]*?role="alert"/);
  assert.match(loginForm, /state\.notice \? \([\s\S]*?role="status"/);
  assert.match(loginForm, /\{state\.error\}/);
  assert.match(loginForm, /\{state\.notice\}/);
  assert.match(signUpForm, /state\.error \? \([\s\S]*?role="alert"/);
  assert.match(signUpForm, /\{state\.error\}/);
  for (const field of ["email", "password", "confirmPassword"]) {
    assert.ok(
      signUpForm.includes(`error={state.fields.${field}}`),
      `sign-up field ${field} keeps its error`,
    );
  }
});

test("the frame uses design tokens, 4 px radii, rem units and the shared focus ring", () => {
  assert.match(frame, /rounded-card/);
  assert.match(frame, /rounded-control/);
  assert.match(frame, /min-h-dvh/);
  assert.doesNotMatch(frame, /#[0-9a-fA-F]{3,8}\b/);
  assert.doesNotMatch(frame, /\b\d+px\b/);
  assert.doesNotMatch(frame, /shadow-|gradient/);
  assert.match(globals, /:focus-visible\s*\{[\s\S]*?outline:\s*0\.125rem solid var\(--accent\)/);
  assert.match(loginForm, /turnstile/i);
  assert.match(loginForm, /name="cf-turnstile-response"/);
});
