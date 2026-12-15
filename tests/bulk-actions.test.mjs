import { test } from "bun:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import {
  BULK_BATCH_SIZE,
  bulkBatches,
  bulkConfirmSentence,
  bulkPressLabel,
  bulkStoppedSentence,
} from "@/lib/bulk";

test("bulk copy names the count and describes the effect in one sentence", () => {
  assert.equal(bulkPressLabel("archive", "contact", 12), "Archive 12 contacts");
  assert.equal(bulkPressLabel("remove", "contact", 1), "Remove 1 contact");
  assert.equal(bulkPressLabel("archive", "lead", 3), "Archive 3 leads");
  assert.equal(bulkConfirmSentence("archive", "contact", 12), "12 contacts leave the list and keep their data.");
  assert.equal(bulkConfirmSentence("remove", "contact", 1), "1 contact moves to the bin for 30 days, and you can restore it.");
  assert.equal(bulkConfirmSentence("archive", "deal", 1), "The deal leaves the board and keeps its data.");
  assert.equal(bulkConfirmSentence("remove", "deal", 1), "The deal moves to the bin for 30 days.");
  assert.match(bulkConfirmSentence("archive", "contact", 12), /^[^.]+\.$/, "one sentence only");
});

test("bulk lists run in batches of at most 100", () => {
  assert.equal(BULK_BATCH_SIZE, 100);
  const ids = Array.from({ length: 250 }, (_, index) => `id-${index}`);
  const batches = bulkBatches(ids);
  assert.deepEqual(
    batches.map((batch) => batch.length),
    [100, 100, 50],
  );
  assert.deepEqual(batches.flat(), ids);
  assert.equal(bulkStoppedSentence("archive", "contact", 120, 130), "120 contacts were archived. 130 contacts did not change.");
});

test("bulk server actions take one capped list and check every row through the tenant-scoped writers", () => {
  const actions = readFileSync("app/(client)/bulk/actions.ts", "utf8");
  assert.match(actions, /z\.array\(z\.uuid\(\)\)\.min\(1\)\.max\(100\)/);
  assert.match(actions, /setContactArchived\(/);
  assert.match(actions, /setContactDeleted\(/);
  assert.match(actions, /setOpportunityArchived\(/);
  assert.match(actions, /setOpportunityDeleted\(/);
  assert.match(actions, /contactCeilingRefusal\(/);
  assert.match(actions, /refused\(result\.error\)/, "a cross-business row counts as refused without naming it");
  assert.doesNotMatch(actions, /belongs to another business|does not exist/i);
});

test("the migration adds the archive and bin columns and tenant-checked RPCs", () => {
  const sql = readFileSync("supabase/migrations/20261215014000_bulk_actions.sql", "utf8");
  assert.match(sql, /alter table public\.contacts\s+add column if not exists archived_at timestamptz/);
  assert.match(sql, /alter table public\.opportunities\s+add column if not exists archived_at timestamptz/);
  assert.match(sql, /alter table public\.opportunities\s+add column if not exists deleted_at timestamptz/);
  for (const fn of [
    "set_tenant_contact_archived",
    "set_tenant_opportunity_archived",
    "set_tenant_opportunity_deleted",
  ]) {
    assert.match(sql, new RegExp(`create or replace function public\\.${fn}`));
  }
  assert.match(sql, /where c\.id = p_contact_id\s+and c\.tenant_id = actor_tenant/);
  assert.match(sql, /where o\.id = p_opportunity_id\s+and o\.tenant_id = actor_tenant/);
  assert.match(sql, /CRM_CONTACT_NOT_FOUND/);
  assert.match(sql, /CRM_OPPORTUNITY_NOT_FOUND/);
});

test("Leads, Contacts and Pipeline expose the same Archive and Remove words", () => {
  const contacts = readFileSync("components/client/contacts/ContactRowActions.tsx", "utf8");
  const leads = readFileSync("components/client/leads/LeadRowActions.tsx", "utf8");
  const pipeline = readFileSync("components/client/PipelineView.tsx", "utf8");
  for (const source of [contacts, leads, pipeline]) {
    assert.match(source, /label:\s*"Archive"/);
    assert.match(source, /label:\s*"Remove"/);
  }
  assert.match(contacts, /bulkPressLabel\("archive", "contact", 1\)/);
  assert.match(leads, /bulkPressLabel\(confirming, "lead", 1\)/);
  assert.match(pipeline, /bulkPressLabel\(dealAction\.action, "deal", 1\)/);
});

test("Leads and Contacts carry ticks, select-all, a bulk bar and cached updates", () => {
  const contacts = readFileSync("components/client/ContactsBrowser.tsx", "utf8");
  const leads = readFileSync("components/client/leads/LeadsList.tsx", "utf8");
  const bar = readFileSync("components/client/BulkActionBar.tsx", "utf8");
  const selection = readFileSync("components/shared/DataTableSelection.tsx", "utf8");
  const cache = readFileSync("components/client/useCachedViews.ts", "utf8");

  assert.match(contacts, /<SelectionProvider ids=/);
  assert.match(contacts, /<DataTable[\s\S]*?select\b/);
  assert.match(contacts, /<BulkActionBar/);
  assert.match(contacts, /hideFromCachedViews/);
  assert.match(leads, /<SelectionProvider ids=/);
  assert.match(leads, /<SelectAllCheckbox \/>/);
  assert.match(leads, /<SelectRowCheckbox/);
  assert.match(leads, /<BulkActionBar/);
  assert.match(leads, /hideFromCachedViews/);
  assert.match(bar, />\s*Archive\s*</);
  assert.match(bar, />\s*Remove\s*</);
  assert.match(bar, /bulkProgressLine/);
  assert.match(selection, /touch-target/);
  assert.match(cache, /const update = useCallback/);
});

test("the stale unused LeadBulkActions path is gone and one limits call site remains", () => {
  assert.equal(existsSync("components/client/LeadBulkActions.tsx"), false);
  const hook = readFileSync("lib/db/contact-limits.ts", "utf8");
  assert.match(hook, /export async function contactCeilingRefusal/);
  assert.match(hook, /lib\/limits\.ts/);
  assert.match(hook, /from "@\/lib\/limits"/);
  const actions = readFileSync("app/(client)/bulk/actions.ts", "utf8");
  assert.equal(actions.match(/await contactCeilingRefusal/g)?.length, 1, "one call site calls the limits engine");
});
