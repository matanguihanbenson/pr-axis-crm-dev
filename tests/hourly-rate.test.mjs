import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const migration = readFileSync(
  "supabase/migrations/20261228180000_tenant_hourly_rate.sql",
  "utf8",
);
const form = readFileSync("components/client/TenantSettingsForm.tsx", "utf8");
const actions = readFileSync("app/(client)/settings/actions.ts", "utf8");

test("the hourly rate migration is safe to run twice and defaults to no rate", () => {
  assert.ok(migration.includes("add column if not exists hourly_rate_cents integer"));
  assert.match(migration, /tenants_hourly_rate_cents_range/);
  assert.ok(migration.includes("if not exists (\n    select 1 from pg_constraint"));
  // A new column with no default and no backfill: every business starts quiet.
  assert.equal(migration.includes("default 0"), false);
  assert.equal(migration.includes("update public.tenants"), false);
  assert.equal(migration.includes("drop "), false);
});

test("the rate is one field on the business details form, with its save", () => {
  assert.ok(form.includes("hourlyRate: string;"));
  assert.ok(form.includes('label="Hourly rate"'));
  assert.ok(form.includes('name="hourlyRate"'));
  assert.ok(form.includes("tenant.hourly_rate_cents / 100).toFixed(2)"));
  // The same form, save path, spinner toast and rollback as every other field.
  assert.ok(form.includes("useOptimisticSave<"));
  assert.ok(form.includes("updateSettingsAction(EMPTY_SETTINGS_STATE, formData)"));
  assert.ok(form.includes("Saving the settings…"));
  assert.ok(form.includes('toastFailed("save your settings", error)'));
});

test("the rate is saved in cents, and empty clears it", () => {
  assert.ok(actions.includes('formData.get("hourlyRate")'));
  assert.ok(actions.includes("rateTyped === \"\" ? null : parsePriceToCents(rateTyped)"));
  assert.ok(actions.includes("Type the hourly rate like 45.00."));
  assert.ok(actions.includes("hourly_rate_cents: rateCents"));
  assert.ok(actions.includes('.eq("id", session.data.tenant.id)'));
  // Only a settings writer reaches it.
  assert.ok(
    actions.indexOf('can(session.data.role, "settings.write")') <
      actions.indexOf("hourly_rate_cents: rateCents"),
  );
});

const clientMigration = readFileSync(
  "supabase/migrations/20261228190000_client_hourly_rate.sql",
  "utf8",
);
const contactForm = readFileSync("components/client/ContactForm.tsx", "utf8");
const contactActions = readFileSync("app/(client)/contacts/actions.ts", "utf8");

test("a client rate migration is safe to run twice and follows the business rate by default", () => {
  assert.ok(clientMigration.includes("add column if not exists hourly_rate_cents integer"));
  assert.match(clientMigration, /contacts_hourly_rate_cents_range/);
  assert.ok(clientMigration.includes("if not exists (\n    select 1 from pg_constraint"));
  assert.equal(clientMigration.includes("default 0"), false);
  assert.equal(clientMigration.includes("update public.contacts"), false);
  assert.equal(clientMigration.includes("drop "), false);
});

test("the client's edit form carries its own rate through the same save", () => {
  assert.ok(contactForm.includes('label="Hourly rate"'));
  assert.ok(contactForm.includes('name="hourlyRate"'));
  assert.ok(contactForm.includes("contact.hourly_rate_cents == null"));
  assert.ok(contactForm.includes("An empty field uses the business rate."));
  // The same form, save path, spinner toast and rollback as every other field.
  assert.ok(contactForm.includes("useOptimisticSave<"));
  assert.ok(contactForm.includes("updateContactAction(EMPTY_CONTACT_STATE, formData)"));
  assert.ok(contactForm.includes("Saving the contact…"));

  assert.ok(contactActions.includes('formData.get("hourlyRate")'));
  assert.ok(contactActions.includes("Type the hourly rate like 60.00."));
  assert.ok(contactActions.includes("hourly_rate_cents: rateCents"));
  assert.ok(contactActions.includes('formData.has("hourlyRate")'));
});
