import { test } from "bun:test";
import assert from "node:assert/strict";
import { checkAddress, formatAddress } from "@/lib/mail/address";

/**
 * The strict address checker. One test per refusal, and each fails if that
 * refusal is removed from `checkAddress` or `formatAddress`.
 */

test("a real mailbox is accepted", () => {
  for (const value of [
    "alice@example.com",
    "alice.smith+crm@mail.example.co.uk",
    "A_B-9%x@sub.example.com",
  ]) {
    const result = checkAddress(value);
    assert.equal(result.ok, true, value);
    assert.equal(result.ok && result.value, value);
  }
});

test("an empty address is refused", () => {
  assert.deepEqual(checkAddress(""), { ok: false, reason: "empty" });
  assert.deepEqual(checkAddress(null), { ok: false, reason: "empty" });
  assert.deepEqual(checkAddress(42), { ok: false, reason: "empty" });
});

test("an address with a line break is refused", () => {
  assert.equal(checkAddress("alice@example.com\r\nBcc: eve@example.com").ok, false);
  assert.deepEqual(checkAddress("alice@example.com\n"), {
    ok: false,
    reason: "newline",
  });
});

test("an address with a non-ASCII lookalike is refused", () => {
  const result = checkAddress("\u0430lice@example.com");
  assert.deepEqual(result, { ok: false, reason: "non_ascii" });
});

test("an address with a comma is refused", () => {
  assert.deepEqual(checkAddress("alice@example.com,bob@example.com"), {
    ok: false,
    reason: "comma",
  });
});

test("an address with a colon is refused", () => {
  assert.deepEqual(checkAddress("alice@example.com: bob@example.com"), {
    ok: false,
    reason: "colon",
  });
});

test("a display name is refused, so a hidden second address cannot ride along", () => {
  assert.deepEqual(checkAddress('"Alice" <alice@example.com>'), {
    ok: false,
    reason: "display_name",
  });
  assert.deepEqual(checkAddress('"alice@example.com, bob@example.com" <x@example.com>'), {
    ok: false,
    reason: "display_name",
  });
});

test("an angle bracket inside the local part is refused", () => {
  assert.deepEqual(checkAddress("a<b@example.com"), {
    ok: false,
    reason: "angle_bracket",
  });
  assert.deepEqual(checkAddress("a>b@example.com"), {
    ok: false,
    reason: "angle_bracket",
  });
});

test("an address with whitespace is refused", () => {
  assert.deepEqual(checkAddress(" alice@example.com"), {
    ok: false,
    reason: "whitespace",
  });
  assert.deepEqual(checkAddress("alice @example.com"), {
    ok: false,
    reason: "whitespace",
  });
});

test("an address with a second @ is refused", () => {
  assert.deepEqual(checkAddress("alice@example.com@bob@example.com"), {
    ok: false,
    reason: "second_address",
  });
});

test("a bad local part or domain is refused", () => {
  assert.deepEqual(checkAddress(".alice@example.com"), { ok: false, reason: "local" });
  assert.deepEqual(checkAddress("alice..smith@example.com"), {
    ok: false,
    reason: "local",
  });
  assert.deepEqual(checkAddress("alice@localhost"), { ok: false, reason: "domain" });
  assert.deepEqual(checkAddress("alice@-example.com"), { ok: false, reason: "domain" });
});

test("an over-long address is refused", () => {
  const longLocal = "a".repeat(64);
  const value = `${longLocal}@${"b".repeat(200)}.com`;
  assert.deepEqual(checkAddress(value), { ok: false, reason: "too_long" });
});

test("the formatter quotes a clean display name", () => {
  assert.deepEqual(formatAddress("alice@example.com", "Alice Smith"), {
    ok: true,
    value: '"Alice Smith" <alice@example.com>',
  });
  assert.deepEqual(formatAddress("alice@example.com"), {
    ok: true,
    value: "alice@example.com",
  });
});

test("the formatter refuses a name with a line break or a break-out character", () => {
  assert.deepEqual(formatAddress("alice@example.com", "Alice\r\nBcc: eve@example.com"), {
    ok: false,
    reason: "name_newline",
  });
  assert.deepEqual(formatAddress("alice@example.com", 'Alice" <eve@example.com>'), {
    ok: false,
    reason: "name_character",
  });
  assert.deepEqual(formatAddress("alice@example.com", "Gr\u00fc\u00dfe"), {
    ok: false,
    reason: "name_non_ascii",
  });
});

test("the formatter refuses before it can format a bad address", () => {
  const result = formatAddress("alice@example.com\nBcc: eve@example.com", "Alice");
  assert.deepEqual(result, { ok: false, reason: "newline" });
});
