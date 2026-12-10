/**
 * Two fixed dev logins, one pr-axis admin and one client owner with its own
 * tenant, so the admin app and the client app can be opened on any dev machine.
 *
 * Safe to run twice: an existing login gets the same email and role and a fresh
 * password, never a second account. It writes the plain passwords to
 * `.local/dev-accounts.md`, which git ignores.
 *
 * Run: npm run seed:dev
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { linkMembership } from "@/lib/db/membership";
import { APP_ORIGIN, bookingPageLink } from "@/lib/onboarding";
import type { Tenant } from "@/lib/db/types";

type Account = {
  email: string;
  password: string;
  role: "praxis_admin" | "client_admin";
  startPage: string;
};

const ADMIN: Account = {
  email: "admin.test@pr-axis.dev",
  password: "PrAxis-Admin-2026",
  role: "praxis_admin",
  startPage: "/admin",
};

const CLIENT: Account = {
  email: "client.test@pr-axis.dev",
  password: "PrAxis-Client-2026",
  role: "client_admin",
  startPage: "/dashboard",
};

const CLIENT_TENANT = {
  slug: "pr-axis-test-client",
  businessName: "PrAxis Test Client",
  contactName: "Test Client Owner",
  contactPhone: "+15550100001",
};

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(`CRM_CONFIG_MISSING: ${name} is not set. Add it to .env.local and run again.`);
    process.exit(1);
  }
  return value;
}

if (process.env.VERCEL_ENV === "production") {
  console.error("Refused: this script seeds dev logins and must never run in production.");
  process.exit(1);
}

const url = requireEnv("NEXT_PUBLIC_SUPABASE_URL");
const serviceKey = requireEnv("SUPABASE_SERVICE_ROLE_KEY");
const anonKey = requireEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY");

const admin = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function findUserIdByEmail(email: string): Promise<string | null> {
  const { data, error } = await admin
    .from("profiles")
    .select("id")
    .eq("email", email)
    .maybeSingle<{ id: string }>();
  if (error) throw new Error(`Could not read the profile for ${email}: ${error.message}`);
  if (!data) return null;
  return data.id;
}

/**
 * One Auth user per email. An existing user keeps its id and gets the password
 * and the confirmed email again, so a re-run repairs a forgotten password
 * instead of failing on "already registered".
 */
async function ensureAuthUser(email: string, password: string): Promise<string> {
  const existingId = await findUserIdByEmail(email);

  if (existingId) {
    const updated = await admin.auth.admin.updateUserById(existingId, {
      password,
      email_confirm: true,
    });
    if (updated.error) {
      throw new Error(`Could not update the login for ${email}: ${updated.error.message}`);
    }
    return existingId;
  }

  const created = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (created.error || !created.data.user) {
    throw new Error(
      `Could not create the login for ${email}: ${created.error?.message ?? "no user returned"}`,
    );
  }
  return created.data.user.id;
}

async function ensureAdminProfile(userId: string, email: string): Promise<void> {
  const { error } = await admin.from("profiles").upsert(
    { id: userId, email, role: "praxis_admin", tenant_id: null, active_tenant_id: null },
    { onConflict: "id" },
  );
  if (error) throw new Error(`Could not write the admin profile for ${email}: ${error.message}`);
}

/** The test tenant, active so the client app renders instead of the review screen. */
async function ensureClientTenant(): Promise<Tenant> {
  const { data: existing, error } = await admin
    .from("tenants")
    .select("*")
    .eq("slug", CLIENT_TENANT.slug)
    .maybeSingle<Tenant>();
  if (error) throw new Error(`Could not read the test tenant: ${error.message}`);

  if (existing) {
    // The booking link is stored at creation and never rewritten here.
    const { data: updated, error: updateError } = await admin
      .from("tenants")
      .update({
        business_name: CLIENT_TENANT.businessName,
        contact_name: CLIENT_TENANT.contactName,
        contact_email: CLIENT.email,
        contact_phone: CLIENT_TENANT.contactPhone,
        status: "active",
      })
      .eq("id", existing.id)
      .select("*")
      .single<Tenant>();
    if (updateError) throw new Error(`Could not update the test tenant: ${updateError.message}`);
    return updated;
  }

  const { data: created, error: insertError } = await admin
    .from("tenants")
    .insert({
      business_name: CLIENT_TENANT.businessName,
      slug: CLIENT_TENANT.slug,
      contact_name: CLIENT_TENANT.contactName,
      contact_email: CLIENT.email,
      contact_phone: CLIENT_TENANT.contactPhone,
      booking_link: bookingPageLink(CLIENT_TENANT.slug),
      plan: "crm_system",
      provider: "plivo",
      status: "active",
    })
    .select("*")
    .single<Tenant>();
  if (insertError) throw new Error(`Could not create the test tenant: ${insertError.message}`);
  return created;
}

async function ensureClientProfile(userId: string, email: string, tenantId: string): Promise<void> {
  const { error } = await admin
    .from("profiles")
    .upsert({ id: userId, email, role: "client_admin" }, { onConflict: "id" });
  if (error) throw new Error(`Could not write the client profile for ${email}: ${error.message}`);

  const linked = await linkMembership(admin, {
    tenantId,
    userId,
    role: "client_admin",
  });
  if (!linked.ok) throw new Error(`Could not link the client to its tenant: ${linked.error.message}`);

  // A profile left on an older test tenant follows this run's tenant, so the
  // client always opens the business the file names.
  const { error: activeError } = await admin
    .from("profiles")
    .update({ tenant_id: tenantId, active_tenant_id: tenantId })
    .eq("id", userId);
  if (activeError) {
    throw new Error(`Could not set the client's active tenant: ${activeError.message}`);
  }
}

/** Signs in with the anon key, which is the same password check the login page makes. */
async function passwordWorks(email: string, password: string): Promise<boolean> {
  const anon = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await anon.auth.signInWithPassword({ email, password });
  if (error) return false;
  await anon.auth.signOut();
  return true;
}

function accountsFile(tenants: { slug: string; name: string }): string {
  const rows = [
    ["Admin", ADMIN.email, ADMIN.password, "pr-axis admin", "none", ADMIN.startPage],
    ["Client", CLIENT.email, CLIENT.password, "Owner (client_admin)", `${tenants.name} (${tenants.slug})`, CLIENT.startPage],
  ];
  const table = rows
    .map((row) => `| ${row.join(" | ")} |`)
    .join("\n");

  return `# Dev logins

Local test accounts in the dev database. Never commit this file.

| Account | Email | Password | Role | Tenant | Start page |
| --- | --- | --- | --- | --- | --- |
${table}

App origin: ${APP_ORIGIN}

Made with \`npm run seed:dev\`. Running it again updates these passwords.
`;
}

async function main(): Promise<void> {
  const tenant = await ensureClientTenant();

  const adminId = await ensureAuthUser(ADMIN.email, ADMIN.password);
  await ensureAdminProfile(adminId, ADMIN.email);

  const clientId = await ensureAuthUser(CLIENT.email, CLIENT.password);
  await ensureClientProfile(clientId, CLIENT.email, tenant.id);

  const checks = [
    { email: ADMIN.email, ok: await passwordWorks(ADMIN.email, ADMIN.password) },
    { email: CLIENT.email, ok: await passwordWorks(CLIENT.email, CLIENT.password) },
  ];

  const file = join(process.cwd(), ".local", "dev-accounts.md");
  mkdirSync(join(process.cwd(), ".local"), { recursive: true });
  writeFileSync(
    file,
    accountsFile({ slug: tenant.slug, name: tenant.business_name }),
    { mode: 0o600 },
  );

  console.log(`Admin:  ${ADMIN.email} (${ADMIN.startPage})`);
  console.log(`Client: ${CLIENT.email} (${CLIENT.startPage}), tenant ${tenant.business_name}`);
  console.log(`Logins written to ${file}`);

  const failed = checks.filter((check) => !check.ok);
  if (failed.length > 0) {
    console.error(`Sign-in check failed for: ${failed.map((check) => check.email).join(", ")}`);
    process.exit(1);
  }
  console.log("Sign-in check passed for both accounts.");
}

await main();
