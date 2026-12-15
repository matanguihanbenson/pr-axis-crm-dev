import { test } from "bun:test";
import assert from "node:assert/strict";
import { tenantCodeFromAddress } from "@/lib/mail/address";
import {
  canReplyOnThread,
  decideMailState,
  isAutoSubmitted,
  mailAuthVerdict,
} from "@/lib/mail/checks";

/**
 * The pure mail checks. Each case fails if its rule is removed, and none needs
 * a provider or a live host.
 */

test("the tenant code is the local part of the address", () => {
  assert.equal(tenantCodeFromAddress("acme@mail.example.test"), "acme");
  assert.equal(tenantCodeFromAddress("Acme-2@mail.example.test"), "acme-2");
  assert.equal(tenantCodeFromAddress("no-at-sign"), null);
  assert.equal(tenantCodeFromAddress("@mail.example.test"), null);
  assert.equal(tenantCodeFromAddress("bad_code@mail.example.test"), null);
});

test("only three passes verify a message", () => {
  assert.equal(
    mailAuthVerdict({ spf: "pass", dkim: "pass", dmarc: "pass" }).verified,
    true,
  );
  for (const result of [
    { spf: "fail", dkim: "pass", dmarc: "pass" },
    { spf: "pass", dkim: "none", dmarc: "pass" },
    { spf: "pass", dkim: "pass", dmarc: "fail" },
    { spf: "pass", dkim: "pass" },
  ]) {
    assert.equal(mailAuthVerdict(result).verified, false, JSON.stringify(result));
  }
});

test("an auto-submitted header is dropped, and `no` is not", () => {
  assert.equal(isAutoSubmitted("auto-replied"), true);
  assert.equal(isAutoSubmitted("auto-forwarded"), true);
  assert.equal(isAutoSubmitted("Auto-Generated; from=system"), true);
  assert.equal(isAutoSubmitted("no"), false);
  assert.equal(isAutoSubmitted(""), false);
  assert.equal(isAutoSubmitted(null), false);
});

test("the forward decision puts every other case in its own state", () => {
  const base = { tenantResolved: true, verified: true, isContact: true, autoSubmitted: false };
  assert.equal(decideMailState(base), "forwarded");
  assert.equal(decideMailState({ ...base, tenantResolved: false }), "failed");
  assert.equal(decideMailState({ ...base, verified: false }), "unverified");
  assert.equal(decideMailState({ ...base, isContact: false }), "quarantined");
  assert.equal(decideMailState({ ...base, autoSubmitted: true }), "quarantined");
});

test("one thread takes one reply a day", () => {
  const now = new Date("2026-12-11T12:00:00.000Z");
  assert.equal(canReplyOnThread(null, now), true);
  assert.equal(canReplyOnThread("2026-12-10T11:59:59.000Z", now), true);
  assert.equal(canReplyOnThread("2026-12-11T11:59:59.000Z", now), false);
  assert.equal(canReplyOnThread("2026-12-11T12:00:00.000Z", now), false);
});
