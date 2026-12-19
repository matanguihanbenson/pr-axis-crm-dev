import { test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  STEP_INTRO,
  STEP_KEYS,
  STEP_LABEL,
  STEP_QUESTION,
  TOTAL_STEPS,
  businessStepSchema,
  canDiscardUnverifiedSignup,
  firstIncompleteStep,
  nextStep,
  previousStep,
  stepNumberFor,
} from "@/lib/onboarding-flow";

const stepper = readFileSync("components/onboarding/OnboardingStepper.tsx", "utf8");
const exit = readFileSync("components/onboarding/OnboardingExit.tsx", "utf8");
const actions = readFileSync("app/onboarding/actions.ts", "utf8");
const signupDb = readFileSync("lib/db/signup.ts", "utf8");
const authShell = readFileSync("components/auth/AuthShell.tsx", "utf8");
const signUpForm = readFileSync("components/auth/SignUpForm.tsx", "utf8");
const signupPage = readFileSync("app/signup/page.tsx", "utf8");
const verifyPage = readFileSync("app/onboarding/verify/page.tsx", "utf8");
const verifyForm = readFileSync("components/onboarding/SignupVerifyForm.tsx", "utf8");
const invitedPage = readFileSync("app/onboarding/[slug]/page.tsx", "utf8");
const guides = readFileSync("lib/guides-content.ts", "utf8");

function block(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  assert.ok(start >= 0, `missing ${startMarker}`);
  const end = source.indexOf(endMarker, start + startMarker.length);
  assert.ok(end > start, `missing ${endMarker}`);
  return source.slice(start, end);
}

test("the onboarding step flow keeps five ordered steps and one question per screen", () => {
  assert.deepEqual([...STEP_KEYS], ["business", "hours", "contact", "services", "brand"]);
  assert.equal(TOTAL_STEPS, 5);
  for (const step of STEP_KEYS) {
    assert.ok(STEP_LABEL[step].length > 0);
    assert.ok(STEP_QUESTION[step].endsWith("?"), `${step} asks a question`);
    assert.ok(STEP_INTRO[step].length > 10);
  }
  assert.equal(new Set(Object.values(STEP_QUESTION)).size, STEP_KEYS.length + 1);
  assert.equal(STEP_QUESTION.done, "Ready to send it in?");
  assert.equal(stepNumberFor("business"), 1);
  assert.equal(stepNumberFor("hours"), 2);
  assert.equal(stepNumberFor("brand"), 5);
  assert.equal(stepNumberFor("done"), 5);

  assert.equal(nextStep("business"), "hours");
  assert.equal(nextStep("brand"), "done");
  assert.equal(previousStep("business"), null);
  assert.equal(previousStep("brand"), "services");
  assert.equal(firstIncompleteStep({ business: true, hours: true, contact: true, services: true, brand: true }), "done");
  assert.equal(
    firstIncompleteStep({ business: true, hours: false, contact: false, services: false, brand: false }),
    "hours",
  );
});

test("a business creates fine with no logo and keeps the required data the same", () => {
  const base = {
    businessName: "Maple Studio",
    slug: "maple-studio",
    businessAddress: "",
  };
  const withoutLogo = businessStepSchema.safeParse(base);
  assert.equal(withoutLogo.success, true);
  assert.equal(withoutLogo.data.logoUrl, undefined);
  assert.equal(businessStepSchema.safeParse({ ...base, logoUrl: "" }).success, true);
  assert.equal(businessStepSchema.safeParse({ ...base, logoUrl: "https://cdn.example.com/logo.png" }).success, true);
  assert.equal(businessStepSchema.safeParse({ ...base, logoUrl: "not-a-url" }).success, false);
  assert.equal(businessStepSchema.safeParse({ ...base, template: "appointment" }).success, true);

  assert.equal(businessStepSchema.safeParse({ ...base, businessName: "" }).success, false);
  assert.equal(businessStepSchema.safeParse({ ...base, slug: "" }).success, false);
  assert.equal(businessStepSchema.safeParse({ ...base, slug: "Maple Studio!" }).success, false);
});

test("only an unverified signup with no saved answers is discarded on exit", () => {
  const safe = {
    createdBySignup: true,
    tenantStatus: "onboarding",
    emailVerified: false,
    progressCount: 0,
    memberCount: 1,
    ownerMatches: true,
  };
  assert.equal(canDiscardUnverifiedSignup(safe), true);
  assert.equal(canDiscardUnverifiedSignup({ ...safe, emailVerified: true }), false);
  assert.equal(canDiscardUnverifiedSignup({ ...safe, progressCount: 1 }), false);
  assert.equal(canDiscardUnverifiedSignup({ ...safe, memberCount: 2 }), false);
  assert.equal(canDiscardUnverifiedSignup({ ...safe, ownerMatches: false }), false);
  assert.equal(canDiscardUnverifiedSignup({ ...safe, createdBySignup: false }), false);
  assert.equal(canDiscardUnverifiedSignup({ ...safe, tenantStatus: "ready_for_review" }), false);
});

test("the exit control offers a back or close control and Sign in instead at every step", () => {
  assert.match(exit, /leaveOnboardingAction/);
  assert.match(exit, /ONBOARDING_EXIT\.signInInstead/);
  assert.match(exit, /ONBOARDING_EXIT\.closeLabel/);
  assert.match(exit, /aria-label=\{ONBOARDING_EXIT\.closeLabel\}/);
  assert.match(exit, /href="\/login"/);
  assert.match(exit, />\s*Back\s*</);
  assert.match(exit, /isLoading=\{pending\}/);
  assert.match(exit, /disabled=\{pending\}/);

  assert.match(signupPage, /<AuthShell headerAction=\{<OnboardingExit mode="link" \/>\}>/);
  assert.match(verifyPage, /<AuthShell headerAction=\{<OnboardingExit \/>\}>/);
  assert.match(verifyPage, /<OnboardingExit \/>/);
  assert.match(invitedPage, /<AuthShell headerAction=\{<OnboardingExit mode="link" \/>\}>/);
  assert.match(stepper, /<AuthShell size="xl" headerAction=\{<OnboardingExit \/>\}>/);
  assert.match(verifyForm, /Sign in instead/);
  assert.match(signUpForm, /Create your account/);
  assert.ok(signUpForm.includes("Create account"));
  assert.match(authShell, /size\?: "md" \| "xl"/);
  assert.match(authShell, /headerAction\?: ReactNode/);
  assert.match(authShell, /wide \? "max-w-2xl" : "max-w-md"/);
});

test("leaving signs out cleanly, cleans an unfinished signup and keeps saved drafts", () => {
  const leave = block(actions, "export async function leaveOnboardingAction", "export async function saveStepAction");
  assert.match(leave, /resolveOnboardingAccess\(\)/);
  assert.match(leave, /access\.data\.mode === "session"/);
  assert.match(leave, /discardUnverifiedSignup\(/);
  assert.match(leave, /await clearOnboardingGrant\(\)/);
  assert.match(leave, /supabase\?\.auth\.signOut\(\{ scope: "local" \}\)/);
  assert.match(leave, /redirect\("\/login"\)/);
  assert.ok(leave.indexOf("discardUnverifiedSignup(") < leave.indexOf("clearOnboardingGrant()"));
  assert.ok(leave.indexOf("clearOnboardingGrant()") < leave.indexOf("signOut({ scope: \"local\" })"));
  assert.ok(leave.indexOf("signOut({ scope: \"local\" })") < leave.indexOf('redirect("/login")'));
  assert.match(leave, /logHealthEvent/);

  const discard = block(signupDb, "export async function discardUnverifiedSignup", "\n}\n");
  assert.match(discard, /canDiscardUnverifiedSignup\(/);
  assert.match(discard, /\.from\("tenants"\)\.delete\(\)\.eq\("id", tenantId\)/);
  assert.match(discard, /admin\.auth\.admin\.deleteUser\(userId\)/);
  assert.match(discard, /\.from\("onboarding_invites"\)[\s\S]*\.eq\("tenant_id", tenantId\)[\s\S]*\.not\("used_at", "is", null\)/);
  assert.match(discard, /\.from\("onboarding_progress"\)[\s\S]*\.eq\("tenant_id", tenantId\)/);
  assert.match(discard, /\.from\("tenant_members"\)[\s\S]*\.eq\("tenant_id", tenantId\)/);
  assert.match(discard, /\.from\("tenant_members"\)[\s\S]*\.eq\("user_id", userId\)[\s\S]*\.neq\("tenant_id", tenantId\)/);
  assert.ok(discard.indexOf("otherMemberships.data.length === 0") < discard.indexOf("deleteUser(userId)"));
  assert.ok(discard.indexOf("deleteUser(userId)") < discard.indexOf('from("tenants").delete()'));
});

test("the onboarding screen asks friendly questions, shows progress and makes the template choice tappable", () => {
  assert.equal((stepper.match(/<h1\b/g) ?? []).length, 1);
  assert.match(stepper, /STEP_QUESTION\[step\]/);
  assert.match(stepper, /STEP_LABEL\[step\]/);
  assert.match(stepper, /<progress/);
  assert.match(stepper, /value=\{stepNumber\}/);
  assert.match(stepper, /max=\{TOTAL_STEPS\}/);
  assert.match(stepper, /aria-label="Onboarding progress"/);
  assert.match(stepper, /Step \{stepNumber\} of \{TOTAL_STEPS\}/);
  assert.match(stepper, /type="radio"/);
  assert.match(stepper, /name="workspace-template"/);
  assert.match(stepper, /Standard CRM/);
  assert.match(stepper, /Appointment-based business/);
  assert.match(stepper, /data-selected=\{selected \? "true" : "false"\}/);
  assert.match(stepper, /focus-within:outline-2/);
  assert.match(stepper, /onClick=\{onSkipLogo\}/);
  assert.match(stepper, /Business logo/);
  assert.match(stepper, />\s*Optional\s*</);
  assert.match(stepper, />\s*Skip for now\s*</);
  assert.doesNotMatch(stepper, /<Select[^>]*value=\{business\.template/);
});

test("the logo input is optional and saving or finishing waits for the server", () => {
  const logo = block(stepper, "ref={logoInput}", "onChange={(event) => setLogoFile");
  assert.doesNotMatch(logo, /\brequired\b/);
  assert.match(stepper, /if \(logoFile\)/);
  assert.ok(stepper.indexOf("await uploadLogoAction(form)") < stepper.indexOf('persist("business", next)'));
  assert.match(stepper, /const next = \{ \.\.\.business, logoUrl: business\.logoUrl \?\? "" \}/);

  const onSubmit = block(stepper, "function onSubmit()", "function updateHours(");
  assert.ok(onSubmit.indexOf("await submitOnboardingAction()") < onSubmit.indexOf("setSubmitted(true)"));
  assert.ok(onSubmit.indexOf("if (result.error)") < onSubmit.indexOf("setSubmitted(true)"));
  assert.match(stepper, /submitted \? "You're all set\." : STEP_QUESTION\[step\]/);
  assert.match(stepper, /\{submitted \? \(/);
  assert.match(stepper, /SUBMIT_NOTICE/);
  assert.match(stepper, /Submit onboarding/);

  const saveLater = block(stepper, "function onSaveLater()", "function onSubmit()");
  assert.match(saveLater, /const saved = await persist\("hours"[\s\S]*if \(saved\) setNotice\(SAVED_NOTICE\);/);
  assert.match(saveLater, /if \(\(await saveCurrent\(\)\) === "saved"\) setNotice\(SAVED_NOTICE\);/);
  const skipLogo = block(stepper, "function onSkipLogo()", "function onSkipHours()");
  assert.ok(skipLogo.indexOf('await persist("business", next)') < skipLogo.indexOf("advance()"));
});

test("client help explains account creation, leaving safely and the optional logo", () => {
  const article = block(guides, 'slug: "create-your-account"', 'slug: "set-your-time-zone"');
  assert.match(article, /optional/i);
  assert.match(article, /Skip for now/);
  assert.match(article, /Sign in instead/);
  assert.match(article, /unfinished signup is removed/);
  assert.match(article, /Business logo/);
  assert.ok(!article.includes("\u2014"), "the help copy has no em dash");

  const timeZone = block(guides, 'slug: "set-your-time-zone"', 'slug: "the-address-customers-answer"');
  assert.match(timeZone, /When are you usually open\?/);
  assert.doesNotMatch(timeZone, /heading reads \*\*Opening hours\*\*/);
  const address = block(guides, 'slug: "the-address-customers-answer"', 'slug: "send-a-test-message"');
  assert.match(address, /How can customers reach you\?/);
  const lead = block(guides, 'slug: "what-happens-to-a-new-lead"', 'slug: "open-your-setup-again"');
  assert.match(lead, /What do you help customers with\?/);
});
