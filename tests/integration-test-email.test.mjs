import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

mock.module("server-only", () => ({}));

const { countKeyed } = await import("@/lib/http/request-guard");
const { TEST_EMAIL_COPY, TEST_EMAIL_LIMIT, testEmailSentLine, testEmailTime } =
  await import("@/lib/mail/test-email");

/**
 * One plain test email to the owner: no address from the screen, two sends in
 * ten minutes, success only after the provider accepts, and a plain line when
 * the provider refuses.
 */

test("the limit is two sends per owner in ten minutes", () => {
  assert.equal(TEST_EMAIL_LIMIT.sends, 2);
  assert.equal(TEST_EMAIL_LIMIT.windowMs, 10 * 60_000);

  const key = `test-email-limit-${Date.now()}-${Math.random()}`;
  assert.equal(countKeyed(2, 10 * 60_000, key), false, "the first send is allowed");
  assert.equal(countKeyed(2, 10 * 60_000, key), false, "the second send is allowed");
  assert.equal(countKeyed(2, 10 * 60_000, key), true, "the third send is refused");
  assert.equal(countKeyed(2, 10 * 60_000, `other-${key}`), false, "another owner has own budget");
});

test("the copy matches the page, the toast and the two plain lines", () => {
  assert.equal(TEST_EMAIL_COPY.sending, "Sending the test email...");
  assert.equal(
    TEST_EMAIL_COPY.refused,
    "The email service refused the message. Check the sending domain in Settings, Email.",
  );
  assert.equal(TEST_EMAIL_COPY.limited, "Wait a few minutes before you send another test.");
  assert.equal(testEmailTime(new Date("2026-12-21T06:40:00.000Z"), "Asia/Manila"), "14:40");
  assert.equal(
    testEmailSentLine("maria@example.com", "06:40"),
    "A test email was sent to maria@example.com at 06:40.",
  );
});

test("the action sends to the signed-in owner and takes no address", () => {
  const action = readFileSync("app/(client)/settings/integrations/actions.ts", "utf8");
  assert.match(action, /export async function sendTestEmailAction\(\): Promise<TestEmailResult>/);
  assert.equal(/sendTestEmailAction\(\s*\w/.test(action), false, "the action has no input to point elsewhere");
  assert.match(action, /session\.data\.role !== "client_admin"/);
  assert.match(action, /const \{ tenant, email \} = session\.data/);
  assert.match(action, /countKeyed\(TEST_EMAIL_LIMIT\.sends, TEST_EMAIL_LIMIT\.windowMs, key\)/);
  assert.match(action, /to: email,/);
  assert.match(action, /TEST_EMAIL_COPY\.refused/);
  assert.match(action, /TEST_EMAIL_COPY\.limited/);
  assert.match(action, /platformFromAddress\(\)/);

  const button = readFileSync("components/client/settings/SendTestEmailButton.tsx", "utf8");
  assert.match(button, /Send a test email/);
  assert.match(button, /TEST_EMAIL_COPY\.sending/);
  assert.match(button, /sendTestEmailAction\(\)/);
  assert.equal(button.includes("<input"), false, "there is no field for another address");
  assert.equal(button.includes("type=\"email\""), false);

  const page = readFileSync("app/(client)/settings/integrations/page.tsx", "utf8");
  assert.match(page, /\{row\.id === "email" \? <SendTestEmailButton \/> : null\}/);
});
