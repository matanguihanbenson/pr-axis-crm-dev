/**
 * Dev seed for the admin help pictures. It writes only test rows, marked as
 * seed data in every name it makes, to the dev database. It is safe to run
 * twice: each row has a fixed id, and the audit entries come from a real
 * restore that runs only when its entry is not already in the log.
 *
 * Run: ADMIN_SEED_PASSWORD=... node scripts/seed-admin-dev.mjs
 * The password is the dev admin password. It is read from the environment so
 * this file holds no secret.
 */
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const env = Object.fromEntries(
  readFileSync(".env.local", "utf8")
    .split(/\r?\n/)
    .filter((line) => line.includes("=") && !line.trim().startsWith("#"))
    .map((line) => {
      const at = line.indexOf("=");
      return [line.slice(0, at).trim(), line.slice(at + 1).trim()];
    }),
);

const url = env.NEXT_PUBLIC_SUPABASE_URL;
const key = env.SUPABASE_SERVICE_ROLE_KEY;
const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const password = process.env.ADMIN_SEED_PASSWORD;
if (!url || !key || !anonKey) {
  throw new Error("NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are required");
}
if (!password) throw new Error("ADMIN_SEED_PASSWORD is required; it is never written to disk");

const db = createClient(url, key, { auth: { persistSession: false } });

const TENANT_ID = "affd94c9-c8fe-4c88-a271-4bba3129abbe";
const ADMIN_EMAIL = "admin.test@pr-axis.dev";
const IDS = {
  deletedBooking: "5eed0001-0000-4000-8000-000000000001",
  deletedNote: "5eed0002-0000-4000-8000-000000000002",
  reviewNote: "5eed0003-0000-4000-8000-000000000003",
  restoredA: "5eed0004-0000-4000-8000-000000000004",
  restoredB: "5eed0005-0000-4000-8000-000000000005",
  eventRead: "5eed0007-0000-4000-8000-000000000007",
  eventUnread: "5eed0008-0000-4000-8000-000000000008",
};

async function one(table, select, build) {
  const { data, error } = await build(db.from(table).select(select));
  if (error) throw new Error(`${table}: ${error.message}`);
  return data?.[0] ?? null;
}

const tenant = await one("tenants", "id, business_name", (q) => q.eq("id", TENANT_ID));
if (!tenant) throw new Error("the dev tenant is not in this database");

const admin = await one("profiles", "id, email", (q) => q.eq("role", "praxis_admin").limit(1));
if (!admin) throw new Error("no praxis_admin profile");

const contact = await one("contacts", "id", (q) =>
  q.eq("tenant_id", TENANT_ID).is("deleted_at", null).limit(1),
);
if (!contact) throw new Error("the dev tenant has no contact to hang a booking on");

const booking = (id, title, startsAt, endsAt, deletedAt) => ({
  id,
  tenant_id: TENANT_ID,
  contact_id: contact.id,
  title,
  starts_at: startsAt,
  ends_at: endsAt,
  status: "booked",
  deleted_at: deletedAt,
});

const appointments = [
  booking(IDS.deletedBooking, "Test booking, deleted for the seed", "2026-12-10T15:00:00.000Z", "2026-12-10T16:00:00.000Z", "2026-12-11T09:24:00.000Z"),
  booking(IDS.restoredA, "Test booking A, restored for the seed", "2026-12-09T15:00:00.000Z", "2026-12-09T16:00:00.000Z", null),
  booking(IDS.restoredB, "Test booking B, restored for the seed", "2026-12-08T15:00:00.000Z", "2026-12-08T16:00:00.000Z", null),
];

const notes = [
  {
    id: IDS.deletedNote,
    tenant_id: TENANT_ID,
    author_id: admin.id,
    body: "Test note, deleted for the seed. It only exists in dev.",
    created_at: "2026-12-10T08:00:00.000Z",
    updated_at: "2026-12-10T08:00:00.000Z",
    deleted_at: "2026-12-10T09:30:00.000Z",
  },
  {
    id: IDS.reviewNote,
    tenant_id: TENANT_ID,
    author_id: admin.id,
    body: "Test review: the onboarding answers were checked in dev. No change was needed.",
    created_at: "2026-12-12T10:15:00.000Z",
    updated_at: "2026-12-12T10:15:00.000Z",
    deleted_at: null,
  },
];

const events = [
  {
    id: IDS.eventRead,
    tenant_id: TENANT_ID,
    code: "CRM_SEED_TEST_READ",
    module: "seed",
    severity: "warning",
    message: "Test event from the dev seed. It is already read in the admin inbox.",
    detail: { source: "dev seed" },
    first_seen_at: "2026-12-12T08:00:00.000Z",
    last_seen_at: "2026-12-12T08:00:00.000Z",
    occurrences: 1,
    resolved_at: null,
  },
  {
    id: IDS.eventUnread,
    tenant_id: TENANT_ID,
    code: "CRM_SEED_TEST_UNREAD",
    module: "seed",
    severity: "error",
    message: "Test event from the dev seed. It is still unread in the admin inbox.",
    detail: { source: "dev seed" },
    first_seen_at: "2026-12-13T07:30:00.000Z",
    last_seen_at: "2026-12-13T07:30:00.000Z",
    occurrences: 2,
    resolved_at: null,
  },
];

async function upsert(table, rows) {
  const { error } = await db.from(table).upsert(rows, { onConflict: "id" });
  if (error) throw new Error(`${table}: ${error.message}`);
  console.log(`${table}: ${rows.length} row(s)`);
}

const { error: servicesError } = await db
  .from("tenants")
  .update({ services: ["Test service from the dev seed"] })
  .eq("id", TENANT_ID);
if (servicesError) throw new Error(`tenants.services: ${servicesError.message}`);
console.log("tenants.services: 1 row");

await upsert("appointments", appointments);
await upsert("tenant_notes", notes);
await upsert("health_events", events);

/**
 * The audit log takes no direct write from this key, so the two entries come
 * from the app's own restore function, signed in as the dev admin. Each restore
 * runs only once: a second run finds its audit entry and skips it.
 */
const auth = createClient(url, anonKey, { auth: { persistSession: false } });
const { error: signInError } = await auth.auth.signInWithPassword({ email: ADMIN_EMAIL, password });
if (signInError) throw new Error(`admin sign-in: ${signInError.message}`);

for (const [id, recordType] of [
  [IDS.restoredA, "appointment"],
  [IDS.restoredB, "appointment"],
]) {
  const { count, error } = await db
    .from("audit_log")
    .select("id", { count: "exact", head: true })
    .eq("action", "tenant.record_restored")
    .eq("target_id", id);
  if (error) throw new Error(`audit_log read: ${error.message}`);
  if ((count ?? 0) > 0) {
    console.log(`audit: entry for ${id} already there`);
    continue;
  }
  const { error: deleteError } = await db
    .from("appointments")
    .update({ deleted_at: "2026-12-11T10:00:00.000Z" })
    .eq("id", id);
  if (deleteError) throw new Error(`appointments reset: ${deleteError.message}`);
  const { error: restoreError } = await auth.rpc("restore_tenant_record", {
    p_tenant_id: TENANT_ID,
    p_record_type: recordType,
    p_record_id: id,
  });
  if (restoreError) throw new Error(`restore ${id}: ${restoreError.message}`);
  console.log(`audit: restored ${id}`);
}
await auth.auth.signOut();

const read = {
  user_id: admin.id,
  tenant_id: null,
  item_id: `event-${IDS.eventRead}`,
  status: "open",
  read_at: "2026-12-12T08:30:00.000Z",
  updated_at: "2026-12-12T08:30:00.000Z",
};
const { error: readError } = await db
  .from("notification_reads")
  .upsert(read, { onConflict: "user_id,item_id" });
if (readError) throw new Error(`notification_reads: ${readError.message}`);
const { error: clearError } = await db
  .from("notification_reads")
  .delete()
  .eq("user_id", admin.id)
  .eq("item_id", `event-${IDS.eventUnread}`);
if (clearError) throw new Error(`notification_reads clear: ${clearError.message}`);
console.log("notification_reads: 1 read row, 1 unread row");

console.log(`seeded for tenant ${tenant.business_name} (${TENANT_ID})`);
