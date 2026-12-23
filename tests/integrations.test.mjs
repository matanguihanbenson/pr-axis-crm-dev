import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

mock.module("server-only", () => ({}));

const { connectionRows, readinessLine } = await import("@/lib/integration-checks");
const { connectionFacts } = await import("@/lib/db/integration-checks");

const EMPTY_ENV = {
  RESEND_API_KEY: "",
  PLATFORM_EMAIL_FROM: "",
  RESEND_WEBHOOK_SECRET: "",
  WHATSAPP_ACCESS_TOKEN: "",
  WHATSAPP_PHONE_NUMBER_ID: "",
  PLIVO_AUTH_ID: "",
  PLIVO_AUTH_TOKEN: "",
  PLIVO_FROM_NUMBER: "",
  R2_ACCOUNT_ID: "",
  R2_ACCESS_KEY_ID: "",
  R2_SECRET_ACCESS_KEY: "",
  R2_BUCKET_NAME: "",
  POLAR_ACCESS_TOKEN: "",
  POLAR_WEBHOOK_SECRET: "",
};

const ALL_ON = {
  RESEND_WEBHOOK_SECRET: "whsec_inbound_secret_value",
  R2_ACCOUNT_ID: "account-id-value",
  R2_ACCESS_KEY_ID: "access-key-value",
  R2_SECRET_ACCESS_KEY: "secret-key-value",
  R2_BUCKET_NAME: "bucket-name-value",
  POLAR_ACCESS_TOKEN: "polar_access_token_value",
  POLAR_WEBHOOK_SECRET: "polar_webhook_secret_value",
};
const ALL_CHANNELS_ON = { email: true, sms: true, whatsapp: true };

test("the count line says how many connections are ready", () => {
  const facts = connectionFacts(ALL_CHANNELS_ON, ALL_ON);
  const rows = connectionRows(facts);
  assert.equal(rows.length, 6);
  assert.equal(readinessLine(rows), "6 of 6 connections are ready.");

  const half = connectionRows({ ...facts, email: false, payments: false });
  assert.equal(readinessLine(half), "4 of 6 connections are ready.");
  assert.equal(readinessLine([]), "No connections to check.");
});

test("a key that exists reads Connected and a missing key reads Not set up", () => {
  const missing = connectionFacts(
    { email: false, sms: false, whatsapp: false },
    EMPTY_ENV,
  );
  const off = connectionRows(missing);
  assert.deepEqual(
    off.map((row) => [row.id, row.ready]),
    [
      ["email", false],
      ["inbound-mail", false],
      ["whatsapp", false],
      ["telephony", false],
      ["file-storage", false],
      ["payments", false],
    ],
  );

  const on = connectionRows(connectionFacts(ALL_CHANNELS_ON, ALL_ON));
  assert.equal(on.every((row) => row.ready), true);
  assert.equal(on.find((row) => row.id === "file-storage")?.ready, true);
  assert.equal(on.find((row) => row.id === "payments")?.ready, true);

  const partial = connectionFacts(ALL_CHANNELS_ON, {
    ...ALL_ON,
    R2_SECRET_ACCESS_KEY: "",
  });
  const partialRows = connectionRows(partial);
  assert.equal(partialRows.find((row) => row.id === "file-storage")?.ready, false);
  assert.equal(partialRows.find((row) => row.id === "payments")?.ready, true);
});

test("no secret value reaches the page", () => {
  const rows = connectionRows(connectionFacts(ALL_CHANNELS_ON, ALL_ON));
  const pageText = JSON.stringify(rows);
  for (const secret of [
    "whsec_inbound_secret_value",
    "access-key-value",
    "secret-key-value",
    "bucket-name-value",
    "polar_access_token_value",
    "polar_webhook_secret_value",
  ]) {
    assert.equal(pageText.includes(secret), false, `${secret} never leaves the server`);
  }
  assert.equal(rows.every((row) => typeof row.ready === "boolean"), true);

  const page = readFileSync("app/(client)/settings/integrations/page.tsx", "utf8");
  assert.equal(page.includes("process.env"), false, "the page gets booleans, not keys");
  assert.match(page, /connectionBadge\(row, last\)/, "the badge comes from the shared helper");
  assert.match(page, /readinessLine\(rows\)/);
});

test("the page is owner only and keeps the signed-in business", () => {
  const page = readFileSync("app/(client)/settings/integrations/page.tsx", "utf8");
  assert.match(page, /if \(session\.data\.role !== "client_admin"\) notFound\(\)/);
  assert.match(page, /getClientSession\(\)/);
  assert.equal(
    page.includes("tenantId") || page.includes("searchParams"),
    false,
    "the page takes no business from the request",
  );

  const reader = readFileSync("lib/db/integration-checks.ts", "utf8");
  assert.equal(reader.includes("tenant_credentials"), false, "no business credential is read");
  assert.equal(reader.includes("return"), true);
  assert.match(reader, /platformChannelAvailability\(\)/);
  assert.match(reader, /connectionFacts/);
});

test("the settings area links the page and the rows point at real screens", () => {
  const settings = readFileSync("app/(client)/settings/page.tsx", "utf8");
  assert.match(settings, /href="\/settings\/integrations"/);
  assert.match(settings, /Open Integrations/);

  const links = connectionRows(connectionFacts(ALL_CHANNELS_ON, EMPTY_ENV)).map(
    (row) => row.actionHref,
  );
  assert.deepEqual(links, [
    "/settings?tab=email",
    "/support/guides/setup/the-address-customers-answer",
    "/settings?tab=connections",
    "/settings?tab=connections",
    "/support/guides/contacts-companies/the-contact-page",
    "/settings/plan",
  ]);
});
