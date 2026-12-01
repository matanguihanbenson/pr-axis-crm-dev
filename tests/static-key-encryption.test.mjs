import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

/**
 * N-004 gates. Runs against the dev database with the two static settings
 * replaced by this run's values, then restores whatever was there before.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey || !process.env.CREDENTIALS_ENCRYPTION_KEY) {
  console.log("SKIP static key gates: dev Supabase or the encryption key is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));

const { decryptCredential } = await import("@/lib/utils/crypto");
const { encryptStaticSettings, STATIC_SECRET_KEYS } = await import(
  "@/lib/db/encrypt-static-settings"
);
const { getPlatformResendKey, getPlatformResendView, PLATFORM_RESEND_KEY } = await import(
  "@/lib/email/resend"
);
const { getN8nWritebackKey, getN8nWritebackView, N8N_WRITEBACK_KEY } = await import(
  "@/lib/n8n/config"
);

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const stamp = Date.now();
const PLAIN = {
  [PLATFORM_RESEND_KEY]: `re_plain_${stamp}`,
  [N8N_WRITEBACK_KEY]: `plain-writeback-key-${stamp}-0000`,
};

let snapshot = [];

async function storedValues() {
  const { data, error } = await service
    .from("system_settings")
    .select("key, value")
    .in("key", [...STATIC_SECRET_KEYS]);
  assert.equal(error, null, String(error));
  return Object.fromEntries((data ?? []).map((row) => [row.key, row.value]));
}

beforeAll(async () => {
  const { data, error } = await service
    .from("system_settings")
    .select("key, value, updated_at, updated_by")
    .in("key", [...STATIC_SECRET_KEYS]);
  assert.equal(error, null, String(error));
  snapshot = data ?? [];

  await service.from("system_settings").delete().in("key", [...STATIC_SECRET_KEYS]);
  const { error: seedError } = await service.from("system_settings").insert(
    STATIC_SECRET_KEYS.map((key) => ({
      key,
      value: PLAIN[key],
      updated_at: new Date().toISOString(),
      updated_by: null,
    })),
  );
  assert.equal(seedError, null, String(seedError));
});

afterAll(async () => {
  await service.from("system_settings").delete().in("key", [...STATIC_SECRET_KEYS]);
  if (snapshot.length > 0) {
    const { error } = await service.from("system_settings").insert(snapshot);
    assert.equal(error, null, String(error));
  }
});

test("a stored plaintext key is refused by the decrypting readers", async () => {
  await assert.rejects(
    getPlatformResendKey(),
    (error) => error.code === "CRM_CONFIG_MISSING",
  );
  await assert.rejects(
    getN8nWritebackKey(),
    (error) => error.code === "CRM_CONFIG_MISSING",
  );
});

test("the backfill encrypts both stored values and the readers return them", async () => {
  const results = await encryptStaticSettings(service);
  assert.deepEqual(results, [
    { key: PLATFORM_RESEND_KEY, outcome: "encrypted" },
    { key: N8N_WRITEBACK_KEY, outcome: "encrypted" },
  ]);

  const stored = await storedValues();
  for (const key of STATIC_SECRET_KEYS) {
    assert.notEqual(stored[key], PLAIN[key], `${key} must not stay plaintext`);
    assert.equal(stored[key].split(".").length, 3, `${key} must hold iv.tag.ciphertext`);
    assert.equal(decryptCredential(stored[key]), PLAIN[key]);
  }

  assert.equal(await getPlatformResendKey(), PLAIN[PLATFORM_RESEND_KEY]);
  assert.equal(await getN8nWritebackKey(), PLAIN[N8N_WRITEBACK_KEY]);

  const resendView = await getPlatformResendView();
  assert.equal(resendView.source, "settings");
  assert.equal(resendView.lastFour, PLAIN[PLATFORM_RESEND_KEY].slice(-4));

  const writebackView = await getN8nWritebackView();
  assert.equal(writebackView.source, "settings");
  assert.equal(writebackView.lastFour, PLAIN[N8N_WRITEBACK_KEY].slice(-4));
});

test("a second run leaves already encrypted values untouched", async () => {
  const before = await storedValues();
  const results = await encryptStaticSettings(service);
  assert.deepEqual(results, [
    { key: PLATFORM_RESEND_KEY, outcome: "already_encrypted" },
    { key: N8N_WRITEBACK_KEY, outcome: "already_encrypted" },
  ]);
  assert.deepEqual(await storedValues(), before);
});
