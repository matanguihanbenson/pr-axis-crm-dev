import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { userMessage } from "../lib/errors/index.ts";
import {
  MAIL_FAILURE_WORDS,
  mailFailureLine,
  senderFailureLine,
} from "../lib/mail-failure-words.ts";

const send = readFileSync("app/(client)/quotes/send.ts", "utf8");

const lines = [
  MAIL_FAILURE_WORDS.paused,
  MAIL_FAILURE_WORDS.limit,
  MAIL_FAILURE_WORDS.sender,
  MAIL_FAILURE_WORDS.refused,
  MAIL_FAILURE_WORDS.unknown,
];

test("a paused mail refusal shows the paused line", () => {
  assert.equal(mailFailureLine(userMessage("CRM_MAIL_PAUSED")), MAIL_FAILURE_WORDS.paused);
  assert.match(MAIL_FAILURE_WORDS.paused, /paused/i);
});

test("a cap refusal shows the limit line", () => {
  assert.equal(mailFailureLine(userMessage("CRM_MAIL_OVER_PLAN")), MAIL_FAILURE_WORDS.limit);
  assert.match(MAIL_FAILURE_WORDS.limit, /sending limit/i);
});

test("a missing sender shows the sender line", () => {
  assert.equal(senderFailureLine(""), MAIL_FAILURE_WORDS.sender);
  assert.equal(senderFailureLine("   "), MAIL_FAILURE_WORDS.sender);
  assert.equal(senderFailureLine("shop@example.com"), null);
  assert.match(MAIL_FAILURE_WORDS.sender, /sender address is not set/i);
});

test("a provider refusal shows its own line, not the blanket one", () => {
  assert.equal(mailFailureLine(userMessage("CRM_MAIL_SEND_FAILED")), MAIL_FAILURE_WORDS.refused);
  // A raw provider string is never repeated back to the owner.
  const raw = mailFailureLine("rejected (422) from resend");
  assert.equal(/rejected|resend|422/i.test(raw), false);
  assert.ok(raw.length > 0);
});

test("no failure line carries a provider string or an email address", () => {
  for (const line of [...lines, mailFailureLine("550 smtp refused sender@example.com")]) {
    assert.equal(/@/.test(line), false, `no address in: ${line}`);
    for (const word of ["resend", "smtp", "550", "422", "401", "http", "rejected", "provider"]) {
      assert.equal(line.toLowerCase().includes(word), false, `no ${word} in: ${line}`);
    }
    assert.ok(line.length > 0 && line.length < 130, "one short sentence");
    assert.equal(line.includes("—"), false, "no em dash");
  }
});

test("the quote send uses the shared line for every mail failure", () => {
  assert.ok(send.includes("mailFailureLine(sent.message)"));
  assert.ok(send.includes("senderFailureLine(input.from)"));
  assert.ok(send.indexOf("senderFailureLine(input.from)") < send.indexOf("getQuoteForSend("));
  // The old blanket line is no longer the answer to a failed mail.
  assert.equal(send.includes("return { status: \"failed\", message: QUOTE_SEND.failed };\n  }\n\n  return { status: \"sent\""), false);
});
