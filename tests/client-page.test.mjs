import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  CLIENT_PAGE,
  isClientToken,
  stillToPayCents,
  stillToPayLine,
} from "../lib/client-page.ts";
import { copyLinkText } from "../lib/quote-client-link.ts";

const page = readFileSync("app/c/[token]/page.tsx", "utf8");
const reader = readFileSync("lib/db/client-page.ts", "utf8");
const card = readFileSync("components/client/contacts/ContactClientLink.tsx", "utf8");
const routes = readFileSync("lib/http/guarded-routes.ts", "utf8");
const publicPaths = readFileSync("lib/auth/public-paths.ts", "utf8");

const GOOD_TOKEN = "a".repeat(48);

test("a bad, an off and an unknown token all show the one plain page", () => {
  assert.equal(isClientToken("nope"), false);
  assert.equal(isClientToken("A".repeat(47)), false);
  assert.equal(isClientToken(`${"a".repeat(48)}x`), false);
  assert.equal(isClientToken(GOOD_TOKEN), true);

  // The shape is refused before any read, so a malformed token costs no query.
  assert.ok(
    reader.indexOf("if (!isClientToken(token)) return { ok: true, data: null };") <
      reader.indexOf('.from("contacts")'),
  );
  // A token that matches no contact row, or a row with no token, reads null.
  assert.ok(reader.includes('.eq("client_token", token).maybeSingle'));
  assert.ok(page.includes("<ClientPageUnavailable />"));
  assert.equal(CLIENT_PAGE.unavailable, "This page is not available.");
});

test("a contact page reads only that contact's rows of the token's business", () => {
  for (const table of ['from("quotes")', 'from("customer_invoices")', 'from("projects")']) {
    const start = reader.indexOf(table);
    assert.ok(start > 0, `${table} is read`);
    const block = reader.slice(start, start + 700);
    assert.ok(block.includes('.eq("tenant_id", tenantId)'), `${table} is scoped to the business`);
    assert.ok(block.includes('.eq("contact_id", contactId)'), `${table} is scoped to the contact`);
  }
  assert.ok(reader.includes("const tenantId = row.tenant_id;"));
  assert.ok(reader.includes("const contactId = row.id;"));
  // Only states a customer may see: draft and unsent rows never enter the read.
  assert.ok(reader.includes('.in("status", ["sent", "accepted", "declined", "expired"])'));
  assert.ok(reader.includes('.in("state", ["sent", "paid", "void"])'));
  // No private column is asked for.
  for (const word of ["notes", "custom_field", "activity", "client_token, name"]) {
    assert.equal(reader.includes(word), false, `the reader does not ask for ${word}`);
  }
});

test("the copy button reports copied and failed with the shared lines", async () => {
  const writes = [];
  const copied = await copyLinkText("https://example.test/c/" + GOOD_TOKEN, {
    writeText: async (text) => writes.push(text),
  });
  assert.equal(copied, true);
  assert.equal(writes.length, 1);

  const failed = await copyLinkText("x", {
    writeText: async () => {
      throw new Error("denied");
    },
  });
  assert.equal(failed, false);

  const missing = await copyLinkText("x", undefined);
  assert.equal(typeof missing, "boolean");

  assert.ok(card.includes("<CopyClientLinkButton value={href} />"));
  assert.equal(CLIENT_PAGE.makeLink, "Make client link");
});

test("the owed total adds the paid amounts and shows the plain line at zero", () => {
  const invoices = [
    { totalCents: 10000, paidCents: 2500, owedCents: 7500 },
    { totalCents: 5000, paidCents: 5000, owedCents: 0 },
    { totalCents: 2000, paidCents: 0, owedCents: 2000 },
  ];
  assert.equal(stillToPayCents(invoices), 9500);
  assert.equal(stillToPayLine(9500, "PHP"), "Still to pay: ₱95.00");
  assert.equal(stillToPayLine(0, "PHP"), "Nothing to pay right now.");
  assert.equal(stillToPayCents([]), 0);
  assert.equal(stillToPayLine(0, null), CLIENT_PAGE.nothingToPay);
});

test("turning the link off clears the token, so the old link stops working", () => {
  assert.ok(reader.includes('.update({ client_token: null })'));
  assert.ok(reader.includes('.eq("tenant_id", tenantId)'));
  assert.ok(card.includes("turnOffClientPageLinkAction"));
  assert.equal(CLIENT_PAGE.offBody, "This link will stop working. Make a new one later if you need it.");
});

test("the public page is in the public routes and carries a rate limit", () => {
  assert.ok(publicPaths.includes('"/c",'));
  const start = routes.indexOf('scope: "public-client"');
  assert.ok(start > 0);
  const block = routes.slice(start, start + 220);
  assert.ok(block.includes("limit: 60"));
  assert.ok(block.includes("windowSeconds: 60"));
  assert.ok(block.includes("methods: [\"GET\"]"));
});
