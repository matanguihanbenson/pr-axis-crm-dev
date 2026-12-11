import { test } from "bun:test";
import assert from "node:assert/strict";
import {
  evaluateDomainRecords,
  normalizeDomain,
  sendingDomainRecords,
} from "@/lib/mail/domain";

process.env.MAIL_REPLY_DOMAIN = "mail.example.test";

const KEYS = { dkimSelector: "pr-axis", dkimPublicKey: "MIIBfakekey" };

test("a free mailbox is refused in its own reason", () => {
  assert.deepEqual(normalizeDomain("gmail.com"), {
    ok: false,
    reason: "free_mailbox",
  });
  assert.deepEqual(normalizeDomain("GoogleMail.com"), {
    ok: false,
    reason: "free_mailbox",
  });
});

test("a value with no dot is refused", () => {
  assert.deepEqual(normalizeDomain("localhost"), { ok: false, reason: "no_dot" });
});

test("a website address and an email address become the domain", () => {
  assert.deepEqual(normalizeDomain("https://www.Anas-Shop.example/path?x=1"), {
    ok: true,
    domain: "anas-shop.example",
  });
  assert.deepEqual(normalizeDomain("Ana <ana@anas-shop.example>"), {
    ok: true,
    domain: "anas-shop.example",
  });
});

test("our own domain and its parent are refused", () => {
  assert.deepEqual(normalizeDomain("mail.example.test"), {
    ok: false,
    reason: "our_domain",
  });
  assert.deepEqual(normalizeDomain("example.test"), {
    ok: false,
    reason: "our_domain",
  });
});

test("a bad label or a short top level is refused", () => {
  assert.deepEqual(normalizeDomain("-bad.example"), { ok: false, reason: "invalid" });
  assert.deepEqual(normalizeDomain("bad..example"), { ok: false, reason: "invalid" });
  assert.deepEqual(normalizeDomain("shop.c"), { ok: false, reason: "invalid" });
});

test("the three records carry the names and values the client copies", () => {
  const records = sendingDomainRecords("anas-shop.example", KEYS);
  assert.deepEqual(
    records.map((record) => record.key),
    ["spf", "dkim", "dmarc"],
  );
  assert.equal(records[0].name, "anas-shop.example");
  assert.equal(records[0].value, "v=spf1 include:_spf.resend.com ~all");
  assert.equal(records[1].name, "pr-axis._domainkey.anas-shop.example");
  assert.equal(records[1].value, "v=DKIM1; k=rsa; p=MIIBfakekey");
  assert.equal(records[2].name, "_dmarc.anas-shop.example");
  assert.equal(records[2].value, "v=DMARC1; p=none;");
  for (const record of records) assert.ok(record.purpose.length > 10);
});

test("all three records verify", () => {
  const records = sendingDomainRecords("anas-shop.example", KEYS);
  const outcome = evaluateDomainRecords(
    {
      spf: [records[0].value],
      dkim: [records[1].value],
      dmarc: [records[2].value],
    },
    { dkimPublicKey: KEYS.dkimPublicKey },
  );
  assert.deepEqual(outcome, {
    spf: true,
    dkim: true,
    dmarc: true,
    verified: true,
    missing: [],
  });
});

test("a missing DKIM record is not verified and names DKIM", () => {
  const records = sendingDomainRecords("anas-shop.example", KEYS);
  const outcome = evaluateDomainRecords(
    { spf: [records[0].value], dkim: [], dmarc: [records[2].value] },
    { dkimPublicKey: KEYS.dkimPublicKey },
  );
  assert.equal(outcome.verified, false);
  assert.deepEqual(outcome.missing, ["dkim"]);
});

test("a wrong SPF include or DMARC version fails its own record", () => {
  const records = sendingDomainRecords("anas-shop.example", KEYS);
  const outcome = evaluateDomainRecords(
    {
      spf: ["v=spf1 include:other.example ~all"],
      dkim: [records[1].value],
      dmarc: ["v=DMARC1; p=reject"],
    },
    { dkimPublicKey: KEYS.dkimPublicKey },
  );
  assert.equal(outcome.spf, false);
  assert.equal(outcome.dmarc, true);
  assert.deepEqual(outcome.missing, ["spf"]);
});
