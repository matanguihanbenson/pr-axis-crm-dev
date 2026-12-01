import { test } from "bun:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { verifyTelephonyWebhook } from "@/lib/webhooks/telephony-signature";

const URL = "https://app.example.com/api/webhooks/telephony";
const PARAMS = {
  From: "+15550000001",
  To: "+15550000002",
  CallStatus: "no-answer",
  CallSid: "CA123",
};
const TOKEN = "tenant-auth-token";
const NONCE = "nonce-001";

function signedBody(params = PARAMS) {
  let value = URL;
  for (const name of Object.keys(params).sort()) value += name + params[name];
  return value;
}

function twilioSignature(secret = TOKEN, params = PARAMS) {
  return createHmac("sha1", secret).update(signedBody(params)).digest("base64");
}

function plivoSignature(secret = TOKEN, nonce = NONCE) {
  return createHmac("sha256", secret).update(signedBody() + nonce).digest("base64");
}

function verify(provider, headers, params = PARAMS) {
  return verifyTelephonyWebhook(provider, TOKEN, { url: URL, params, headers });
}

test("Twilio HMAC-SHA1 over the URL and sorted fields verifies", () => {
  const accepted = verify("twilio", new Headers({ "X-Twilio-Signature": twilioSignature() }));
  assert.equal(accepted.ok, true);
  assert.equal(accepted.replayKey, twilioSignature());
  assert.deepEqual(verify("twilio", new Headers()), {
    ok: false,
    reason: "missing_signature",
  });
  assert.deepEqual(
    verify("twilio", new Headers({ "X-Twilio-Signature": "not-a-signature" })),
    { ok: false, reason: "signature_mismatch" },
  );
});

test("a Twilio signature does not verify a changed field or another token", () => {
  const headers = new Headers({ "X-Twilio-Signature": twilioSignature() });
  assert.equal(verify("twilio", headers, { ...PARAMS, From: "+15550000003" }).ok, false);
  assert.deepEqual(
    verifyTelephonyWebhook("twilio", "other-token", { url: URL, params: PARAMS, headers }),
    { ok: false, reason: "signature_mismatch" },
  );
});

test("Twilio field order does not matter, because the fields are sorted", () => {
  const reordered = Object.fromEntries(
    Object.keys(PARAMS)
      .sort()
      .map((key) => [key, PARAMS[key]]),
  );
  const accepted = verify(
    "twilio",
    new Headers({ "X-Twilio-Signature": twilioSignature() }),
    reordered,
  );
  assert.equal(accepted.ok, true);
});

test("Plivo V3 HMAC-SHA256 over the URL, sorted fields and nonce verifies", () => {
  const valid = new Headers({
    "X-Plivo-Signature-V3": plivoSignature(),
    "X-Plivo-Signature-V3-Nonce": NONCE,
  });
  const accepted = verify("plivo", valid);
  assert.equal(accepted.ok, true);
  assert.equal(accepted.replayKey, plivoSignature());

  const noNonce = new Headers({ "X-Plivo-Signature-V3": plivoSignature() });
  assert.deepEqual(verify("plivo", noNonce), { ok: false, reason: "missing_nonce" });

  const wrongSignature = new Headers({
    "X-Plivo-Signature-V3": "bad",
    "X-Plivo-Signature-V3-Nonce": NONCE,
  });
  assert.deepEqual(verify("plivo", wrongSignature), {
    ok: false,
    reason: "signature_mismatch",
  });

  const wrongNonce = new Headers({
    "X-Plivo-Signature-V3": plivoSignature(),
    "X-Plivo-Signature-V3-Nonce": "nonce-002",
  });
  assert.deepEqual(verify("plivo", wrongNonce), {
    ok: false,
    reason: "signature_mismatch",
  });
});

test("the entry point reads only the tenant provider's own headers", () => {
  assert.equal(
    verify("twilio", new Headers({ "X-Twilio-Signature": twilioSignature() })).ok,
    true,
  );
  assert.deepEqual(verify("plivo", new Headers({ "X-Twilio-Signature": twilioSignature() })), {
    ok: false,
    reason: "missing_signature",
  });

  const plivoHeaders = new Headers({
    "X-Plivo-Signature-V3": plivoSignature(),
    "X-Plivo-Signature-V3-Nonce": NONCE,
  });
  assert.deepEqual(verify("twilio", plivoHeaders), {
    ok: false,
    reason: "missing_signature",
  });
});

test("Ma-V3 is accepted only against a signature made with the tenant token", () => {
  const valid = new Headers({
    "X-Plivo-Signature-Ma-V3": plivoSignature(),
    "X-Plivo-Signature-V3-Nonce": NONCE,
  });
  const accepted = verify("plivo", valid);
  assert.equal(accepted.ok, true);
  assert.equal(accepted.replayKey, plivoSignature());

  const wrong = new Headers({
    "X-Plivo-Signature-Ma-V3": plivoSignature("main-account-token"),
    "X-Plivo-Signature-V3-Nonce": NONCE,
  });
  assert.deepEqual(verify("plivo", wrong), { ok: false, reason: "signature_mismatch" });
});

test("Plivo V2 headers alone do not verify", () => {
  const headers = new Headers({
    "X-Plivo-Signature": plivoSignature(),
    "X-Plivo-Signature-V2-Nonce": NONCE,
  });
  assert.deepEqual(verify("plivo", headers), { ok: false, reason: "missing_signature" });
});
