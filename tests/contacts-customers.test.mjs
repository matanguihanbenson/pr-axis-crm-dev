import { afterAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));

/**
 * The customer list and the stage removal.
 *
 * The Contacts page reads won people and filters them by company and tag. No
 * code path reads `contacts.stage`, because the column is gone.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.log("SKIP contacts customer list: Supabase environment is not set.");
  process.exit(0);
}

const { listContacts } = await import("@/lib/db/contacts");

const service = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const stamp = Date.now();
const tenants = [];

afterAll(async () => {
  for (const tenantId of tenants) {
    await service.from("tenants").delete().eq("id", tenantId);
  }
});

async function makeTenant() {
  const { data, error } = await service
    .from("tenants")
    .insert({
      business_name: `Contacts QA ${stamp}`,
      slug: `contacts-qa-${stamp}-${tenants.length}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      a2p_status: "not_required",
      timezone: "UTC",
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  tenants.push(data.id);
  return data.id;
}

async function addContact(tenantId, values) {
  const { data, error } = await service
    .from("contacts")
    .insert({ tenant_id: tenantId, source: "manual", ...values })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  return data.id;
}

test("the contact list reads and filters by the won state, company and tag", async () => {
  const tenantId = await makeTenant();
  const { data: company, error: companyError } = await service
    .from("companies")
    .insert({ tenant_id: tenantId, name: `Northline ${stamp}` })
    .select("id")
    .single();
  assert.equal(companyError, null, String(companyError));

  const wonAt = new Date().toISOString();
  const won = await addContact(tenantId, {
    name: "Won With Company",
    phone: `+1555${String(stamp).slice(-6)}01`,
    lifecycle: "won",
    won_at: wonAt,
    company_id: company.id,
    tags: ["vip"],
  });
  const wonNoTag = await addContact(tenantId, {
    name: "Won Without Tag",
    phone: `+1555${String(stamp).slice(-6)}02`,
    lifecycle: "won",
    won_at: wonAt,
  });
  await addContact(tenantId, {
    name: "Still A Lead",
    phone: `+1555${String(stamp).slice(-6)}03`,
    lifecycle: "lead",
    tags: ["vip"],
  });

  const customers = await listContacts(service, tenantId, { lifecycle: "won" });
  assert.equal(customers.ok, true, String(customers.error));
  assert.deepEqual(
    customers.data.map((row) => row.id).sort(),
    [won, wonNoTag].sort(),
    "only won people are customers",
  );
  assert.ok(customers.data.every((row) => !("stage" in row)), "a customer row has no stage");

  const byCompany = await listContacts(service, tenantId, {
    lifecycle: "won",
    companyId: company.id,
  });
  assert.equal(byCompany.ok, true, String(byCompany.error));
  assert.deepEqual(byCompany.data.map((row) => row.id), [won]);

  const byCompanyName = await listContacts(service, tenantId, {
    lifecycle: "won",
    search: `Northline ${stamp}`,
  });
  assert.equal(byCompanyName.ok, true, String(byCompanyName.error));
  assert.deepEqual(byCompanyName.data.map((row) => row.id), [won]);

  const byTag = await listContacts(service, tenantId, { lifecycle: "won", tag: "vip" });
  assert.equal(byTag.ok, true, String(byTag.error));
  assert.deepEqual(byTag.data.map((row) => row.id), [won]);
});

function closingParen(text, open) {
  let depth = 0;
  let quote = null;
  for (let index = open; index < text.length; index += 1) {
    const char = text[index];
    if (quote) {
      if (char === "\\") index += 1;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === "\"" || char === "'" || char === "`") {
      quote = char;
      continue;
    }
    if (char === "(") depth += 1;
    if (char === ")") {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

function contactsChain(text, start) {
  const open = text.indexOf("(", start);
  const close = closingParen(text, open);
  if (open < 0 || close < 0) return text.slice(start, start + 600);
  let end = close + 1;
  while (true) {
    let cursor = end;
    while (/\s/.test(text[cursor] ?? "")) cursor += 1;
    if (text[cursor] !== ".") break;
    const name = /^[A-Za-z_$][\w$]*/.exec(text.slice(cursor + 1));
    if (!name) break;
    cursor += 1 + name[0].length;
    while (/\s/.test(text[cursor] ?? "")) cursor += 1;
    if (text[cursor] !== "(") break;
    const chainClose = closingParen(text, cursor);
    if (chainClose < 0) break;
    end = chainClose + 1;
  }
  return text.slice(start, end);
}

test("no code path reads contacts.stage", async () => {
  const roots = ["app", "components", "lib"];
  const files = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (/\.(ts|tsx|mjs|js)$/.test(entry.name)) files.push(path);
    }
  };
  for (const root of roots) walk(root);

  for (const file of files) {
    const text = readFileSync(file, "utf8");
    const fromContacts = /\.from\(\s*["']contacts["']\s*\)/g;
    let match;
    while ((match = fromContacts.exec(text)) !== null) {
      const chain = contactsChain(text, match.index);
      const literals = [...chain.matchAll(/["'`]([^"'`]*)["'`]/g)].map((item) => item[1]);
      assert.equal(
        literals.some((literal) => /\bstage\b/.test(literal)),
        false,
        `${file}: a contacts read or filter names stage`,
      );
    }
  }

  const missing = await service.from("contacts").select("stage").limit(1);
  assert.notEqual(missing.error, null, "the database has no contacts.stage column");
});
