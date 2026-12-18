import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * Inbound replies: the Resend webhook refuses unsigned or mismatched requests
 * with a bare 401, ignores other events with 200, matches the recipient
 * business and sender contact case-insensitively within that business only,
 * keeps unmatched replies admin-only, stores plain text only, and lets the
 * owner mark a reply New or Read.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !anonKey || !serviceKey || !databaseUrl) {
  console.log("SKIP email replies: Supabase environment is not set.");
  process.exit(0);
}

process.env.NODE_ENV = "test";
process.env.MAIL_REPLY_DOMAIN = "mail.example.test";
process.env.RESEND_API_KEY = "re_test_inbound_key";
const WEBHOOK_SECRET = "whsec_" + Buffer.from("email-replies-test-secret").toString("base64");
process.env.RESEND_WEBHOOK_SECRET = WEBHOOK_SECRET;

mock.module("server-only", () => ({}));

const { POST } = await import("@/app/api/webhooks/resend-inbound/route");
const {
  cleanReplyText,
  firstTwoLines,
  htmlToPlainText,
  parseFromHeader,
} = await import("@/lib/mail/replies");
const { tenantReplyAddress } = await import("@/lib/mail/reply");
const {
  listInboxReplies,
  listUnmatchedReplies,
  setReplyRead,
} = await import("@/lib/db/email-replies");

const db = connectDatabase(databaseUrl);
const service = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const realFetch = globalThis.fetch.bind(globalThis);
const stamp = Date.now();
const password = `Replies-${stamp}`;
const tenants = [];
const users = [];
const startedAt = new Date().toISOString();

let resendContent = null;
let resendCalls = 0;

globalThis.fetch = async (input, init) => {
  const target =
    typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (target.startsWith("https://api.resend.com/")) {
    resendCalls += 1;
    return new Response(JSON.stringify(resendContent ?? {}), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }
  return realFetch(input, init);
};

let tenantA;
let tenantB;
let ownerA;
let ownerAUserId;
let staffA;
let contactA;
let contactB;

function signedHeaders(raw, { id, timestamp = Math.floor(Date.now() / 1000), secret = WEBHOOK_SECRET } = {}) {
  const payload = `${id}.${timestamp}.${raw}`;
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const signature = createHmac("sha256", key).update(payload).digest("base64");
  return {
    "content-type": "application/json",
    "svix-id": id,
    "svix-timestamp": String(timestamp),
    "svix-signature": `v1,${signature}`,
  };
}

async function postEvent(body, options = {}) {
  const raw = typeof body === "string" ? body : JSON.stringify(body);
  const headers = options.unsigned
    ? { "content-type": "application/json" }
    : options.headers ?? signedHeaders(raw, { id: options.id ?? `msg-${Math.random()}` });
  const request = new Request("http://localhost/api/webhooks/resend-inbound", {
    method: "POST",
    headers,
    body: raw,
  });
  return POST(request);
}

function receivedEvent(emailId, data = {}) {
  return {
    type: "email.received",
    created_at: new Date().toISOString(),
    data: {
      email_id: emailId,
      from: data.from ?? "Casey <casey@example.com>",
      to: data.to ?? [`${tenantA.slug}@mail.example.test`],
      subject: data.subject ?? "Re: Your quote",
      created_at: new Date().toISOString(),
    },
  };
}

async function createTenant(label) {
  const { data, error } = await service
    .from("tenants")
    .insert({
      business_name: `Replies QA ${label} ${stamp}`,
      slug: `reply-qa-${stamp}-${label}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      phone_number: `+1555${String(stamp).slice(-5)}${label === "a" ? "3" : "4"}`,
      timezone: "Asia/Manila",
      currency_code: "USD",
      a2p_status: "not_required",
    })
    .select("id, slug")
    .single();
  assert.equal(error, null, String(error));
  tenants.push(data.id);
  return data;
}

async function createContact(tenantId, name, email) {
  const { data, error } = await service
    .from("contacts")
    .insert({
      tenant_id: tenantId,
      name,
      email,
      phone: `+1555${String(stamp).slice(-4)}${Math.floor(Math.random() * 900)}`,
      source: "manual",
      lifecycle: "lead",
      tags: [],
      booked: false,
      no_show: false,
      job_done: false,
      review_left: false,
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  return data;
}

async function createOwner(tenantId, label, role = "client_admin") {
  const email = `replies-${stamp}-${label}@example.com`;
  const created = await service.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  assert.equal(created.error, null, String(created.error));
  const userId = created.data.user.id;
  users.push(userId);
  const member = await service
    .from("tenant_members")
    .insert({ tenant_id: tenantId, user_id: userId, role });
  assert.equal(member.error, null, String(member.error));
  const profile = await service
    .from("profiles")
    .update({ tenant_id: tenantId, active_tenant_id: tenantId })
    .eq("id", userId);
  assert.equal(profile.error, null, String(profile.error));
  return { email, userId };
}

beforeAll(async () => {
  const migration = readFileSync("supabase/migrations/20261218040000_email_replies.sql", "utf8");
  await db.unsafe(migration);
  await db.unsafe(migration);
  const lockdown = readFileSync(
    "supabase/migrations/20261218100000_email_replies_owner_only.sql",
    "utf8",
  );
  await db.unsafe(lockdown);
  await db.unsafe(lockdown);
  await db.unsafe("notify pgrst, 'reload schema'");
  await new Promise((resolve) => setTimeout(resolve, 1200));

  tenantA = await createTenant("a");
  tenantB = await createTenant("b");
  contactA = await createContact(tenantA.id, "Casey Contact", "Casey@Example.com");
  contactB = await createContact(tenantB.id, "Casey Other", "casey@example.com");
  ownerA = await createOwner(tenantA.id, "a");
  ownerAUserId = ownerA.userId;
  staffA = await createOwner(tenantA.id, "a-staff", "client_user");
}, 60_000);

afterAll(async () => {
  globalThis.fetch = realFetch;
  await service.from("email_replies").delete().in("tenant_id", tenants);
  await db`delete from email_replies where provider_message_id like ${`evt-reply-${stamp}%`}`;
  for (const tenantId of tenants) {
    await service.from("contacts").delete().eq("tenant_id", tenantId);
    await service.from("tenant_members").delete().eq("tenant_id", tenantId);
    await service.from("tenants").delete().eq("id", tenantId);
  }
  for (const userId of users) await service.auth.admin.deleteUser(userId);
  await db`delete from health_events where detail->>'stage' = 'resend-inbound' and first_seen_at >= ${startedAt}::timestamptz`;
  await db.close();
}, 30_000);

test("reply helpers strip quotes, signatures and HTML safely", () => {
  const parsed = parseFromHeader("Casey Example <CASEY@Example.com>");
  assert.equal(parsed.email, "casey@example.com");
  assert.equal(parsed.name, "Casey Example");

  const cleaned = cleanReplyText(
    "Thanks, that works.\n\nOn Tue, Dec 16, 2026 at 10:00 AM Shop <shop@example.com> wrote:\n> Old text\n-- \nCasey",
  );
  assert.equal(cleaned, "Thanks, that works.");
  assert.deepEqual(firstTwoLines("Line one\n\nLine two\nLine three"), ["Line one", "Line two"]);

  const plain = htmlToPlainText("<p>Hello <b>there</b></p><script>alert(1)</script><a href='https://evil.test'>x</a>");
  assert.ok(plain.includes("Hello there"));
  assert.ok(!plain.includes("alert"));
  assert.ok(!plain.includes("evil.test"));
});

test("tenant reply-to uses the configured domain, never a hardcoded address", () => {
  assert.equal(tenantReplyAddress("Acme-Shop"), "acme-shop@mail.example.test");
  const previous = process.env.MAIL_REPLY_DOMAIN;
  delete process.env.MAIL_REPLY_DOMAIN;
  assert.equal(tenantReplyAddress("acme"), null);
  process.env.MAIL_REPLY_DOMAIN = previous;
});

test("an unsigned or mismatched request gets 401 with no detail", async () => {
  resendContent = { id: "unused" };
  const before = resendCalls;
  const body = receivedEvent(`evt-reply-${stamp}-unsigned`);

  const unsigned = await postEvent(body, { unsigned: true });
  assert.equal(unsigned.status, 401);
  assert.equal(await unsigned.text(), "");

  const raw = JSON.stringify(body);
  const badHeaders = signedHeaders(raw, {
    id: "bad",
    secret: "whsec_" + Buffer.from("wrong-secret").toString("base64"),
  });
  const mismatched = await postEvent(raw, { headers: badHeaders });
  assert.equal(mismatched.status, 401);
  assert.equal(await mismatched.text(), "");

  const stale = await postEvent(raw, {
    headers: signedHeaders(raw, {
      id: "stale",
      timestamp: Math.floor(Date.now() / 1000) - 600,
    }),
  });
  assert.equal(stale.status, 401);
  assert.equal(await stale.text(), "");
  assert.equal(resendCalls, before);
});

test("a non-inbound event returns 200 fast and is ignored", async () => {
  const before = resendCalls;
  const response = await postEvent({ type: "email.sent", data: { email_id: "ignored" } });
  assert.equal(response.status, 200);
  assert.equal(resendCalls, before);
});

test("a matching reply is stored once, matched case-insensitively, plain text only", async () => {
  const emailId = `evt-reply-${stamp}-match`;
  resendContent = {
    id: emailId,
    from: "CASEY <casey@example.com>",
    to: [`${tenantA.slug.toUpperCase()}@mail.example.test`],
    subject: "Re: Your quote",
    text: "Thanks, that works.\n\nOn Tue, Dec 16, 2026 at 10:00 AM Shop <shop@example.com> wrote:\n> Old quoted text\n-- \nCasey",
    html: "<p>Thanks</p><script>alert(1)</script><a href='https://evil.test'>click</a>",
    created_at: "2026-12-17T09:00:00.000Z",
  };
  const eventBody = receivedEvent(emailId, {
    from: "CASEY <casey@example.com>",
    to: [`${tenantA.slug.toUpperCase()}@mail.example.test`],
  });
  const response = await postEvent(eventBody);
  assert.equal(response.status, 200);

  const { data: row, error } = await service
    .from("email_replies")
    .select("*")
    .eq("provider_message_id", emailId)
    .single();
  assert.equal(error, null, String(error));
  assert.equal(row.matched, true);
  assert.equal(row.tenant_id, tenantA.id);
  assert.equal(row.contact_id, contactA.id);
  assert.equal(row.from_email, "casey@example.com");
  assert.equal(row.from_name, "CASEY");
  assert.equal(row.subject, "Re: Your quote");
  assert.equal(row.body_text, "Thanks, that works.");
  assert.ok(row.body_full_text.includes("Old quoted text"));
  assert.equal(row.ai_treatment, "untrusted_data");
  assert.equal(row.is_read, false);
  assert.equal(Date.parse(row.received_at), Date.parse("2026-12-17T09:00:00.000Z"));
  const serialized = JSON.stringify(row);
  assert.ok(!serialized.includes("evil.test"));
  assert.ok(!serialized.includes("<script"));

  const callsAfterFirst = resendCalls;
  const retry = await postEvent(eventBody);
  assert.equal(retry.status, 200);
  assert.equal(resendCalls, callsAfterFirst, "a retry does not fetch or write twice");
  const count = await service
    .from("email_replies")
    .select("id", { count: "exact", head: true })
    .eq("provider_message_id", emailId);
  assert.equal(count.count, 1);
});

test("HTML-only content falls back to safe plain text", async () => {
  const emailId = `evt-reply-${stamp}-html`;
  resendContent = {
    id: emailId,
    from: "casey@example.com",
    to: [`${tenantA.slug}@mail.example.test`],
    subject: "HTML reply",
    text: null,
    html: "<p>Hello <b>there</b></p><script>alert(1)</script><a href='https://evil.test'>link</a>",
    created_at: "2026-12-17T09:05:00.000Z",
  };
  const response = await postEvent(receivedEvent(emailId));
  assert.equal(response.status, 200);

  const { data: row, error } = await service
    .from("email_replies")
    .select("body_text, body_full_text, contact_id")
    .eq("provider_message_id", emailId)
    .single();
  assert.equal(error, null, String(error));
  assert.ok(row.body_text.includes("Hello there"));
  assert.ok(!JSON.stringify(row).includes("evil.test"));
  assert.ok(!JSON.stringify(row).includes("script"));
  assert.equal(row.contact_id, contactA.id);
});

test("never guesses across businesses and stores unmatched for admin only", async () => {
  // Sender exists only in tenant B, recipient names tenant A.
  const crossEmail = `evt-reply-${stamp}-cross`;
  resendContent = {
    id: crossEmail,
    from: "Only B <onlyb@example.com>",
    to: [`${tenantA.slug}@mail.example.test`],
    subject: "Cross business",
    text: "I belong to B only.",
    created_at: "2026-12-17T09:10:00.000Z",
  };
  assert.equal((await postEvent(receivedEvent(crossEmail, { from: "Only B <onlyb@example.com>" }))).status, 200);

  // Unknown recipient business.
  const noBizEmail = `evt-reply-${stamp}-nobiz`;
  resendContent = {
    id: noBizEmail,
    from: "casey@example.com",
    to: ["nobody@mail.example.test"],
    subject: "No business",
    text: "Who am I?",
    created_at: "2026-12-17T09:11:00.000Z",
  };
  assert.equal(
    (await postEvent(receivedEvent(noBizEmail, { to: ["nobody@mail.example.test"] }))).status,
    200,
  );

  // Two businesses named by recipients: never pick one.
  const twoBizEmail = `evt-reply-${stamp}-twobiz`;
  resendContent = {
    id: twoBizEmail,
    from: "casey@example.com",
    to: [`${tenantA.slug}@mail.example.test`, `${tenantB.slug}@mail.example.test`],
    subject: "Two businesses",
    text: "Which one?",
    created_at: "2026-12-17T09:12:00.000Z",
  };
  assert.equal(
    (
      await postEvent(
        receivedEvent(twoBizEmail, {
          to: [`${tenantA.slug}@mail.example.test`, `${tenantB.slug}@mail.example.test`],
        }),
      )
    ).status,
    200,
  );

  const { data: unmatched, error } = await service
    .from("email_replies")
    .select("provider_message_id, matched, tenant_id, contact_id, unmatched_reason")
    .in("provider_message_id", [crossEmail, noBizEmail, twoBizEmail]);
  assert.equal(error, null, String(error));
  assert.equal(unmatched.length, 3);
  for (const row of unmatched) {
    assert.equal(row.matched, false);
    assert.equal(row.tenant_id, null);
    assert.equal(row.contact_id, null);
  }
  const cross = unmatched.find((row) => row.provider_message_id === crossEmail);
  assert.equal(cross.unmatched_reason, "contact");
  assert.equal(unmatched.find((row) => row.provider_message_id === noBizEmail).unmatched_reason, "business");
  assert.equal(unmatched.find((row) => row.provider_message_id === twoBizEmail).unmatched_reason, "business");

  const adminList = await listUnmatchedReplies(service, 50);
  assert.equal(adminList.ok, true, JSON.stringify(adminList));
  assert.ok(adminList.data.some((row) => row.fromEmail === "onlyb@example.com"));
});

test("a recipient on a wrong domain never matches a business", async () => {
  const emailId = `evt-reply-${stamp}-wrongdomain`;
  resendContent = {
    id: emailId,
    from: "casey@example.com",
    to: [`${tenantA.slug}@some-other-domain.test`],
    subject: "Wrong domain",
    text: "Attach me to the wrong business?",
    created_at: "2026-12-17T09:15:00.000Z",
  };
  const response = await postEvent(
    receivedEvent(emailId, {
      from: "casey@example.com",
      to: [`${tenantA.slug}@some-other-domain.test`],
    }),
  );
  assert.equal(response.status, 200);
  const { data: row, error } = await service
    .from("email_replies")
    .select("matched, tenant_id, contact_id, unmatched_reason")
    .eq("provider_message_id", emailId)
    .single();
  assert.equal(error, null, String(error));
  assert.equal(row.matched, false);
  assert.equal(row.tenant_id, null);
  assert.equal(row.contact_id, null);
  assert.equal(row.unmatched_reason, "business");
});

test("tenant isolation hides unmatched and other-business replies; owner sets New or Read", async () => {
  // A matched reply for tenant B.
  const emailIdB = `evt-reply-${stamp}-matchb`;
  resendContent = {
    id: emailIdB,
    from: "casey@example.com",
    to: [`${tenantB.slug}@mail.example.test`],
    subject: "B only",
    text: "Hello B.",
    created_at: "2026-12-17T09:20:00.000Z",
  };
  const eventB = {
    type: "email.received",
    created_at: new Date().toISOString(),
    data: {
      email_id: emailIdB,
      from: "casey@example.com",
      to: [`${tenantB.slug}@mail.example.test`],
      subject: "B only",
    },
  };
  assert.equal((await postEvent(eventB)).status, 200);

  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const signed = await client.auth.signInWithPassword({ email: ownerA.email, password });
  assert.equal(signed.error, null, String(signed.error));

  const own = await listInboxReplies(client, tenantA.id);
  assert.equal(own.ok, true, JSON.stringify(own));
  assert.equal(own.data.length, 2, "owner A sees only tenant A's matched replies");
  assert.ok(!own.data.some((row) => row.subject === "B only"));
  assert.ok(!own.data.some((row) => row.subject === "Cross business"));
  const matchedA = own.data.find((row) => row.subject === "Re: Your quote");
  assert.ok(matchedA, "tenant A's matched reply is listed");
  assert.equal(matchedA.contactName, "Casey Contact");
  assert.equal(matchedA.preview.split("\n")[0], "Thanks, that works.");
  assert.ok(Date.parse(own.data[0].receivedAt) >= Date.parse(own.data[1].receivedAt), "newest first");

  const directB = await client.from("email_replies").select("id").eq("tenant_id", tenantB.id);
  assert.equal(directB.error, null, String(directB.error));
  assert.equal(directB.data.length, 0);

  const directUnmatched = await client.from("email_replies").select("id").eq("matched", false);
  assert.equal(directUnmatched.error, null, String(directUnmatched.error));
  assert.equal(directUnmatched.data.length, 0);

  const target = matchedA;
  // The owner can change only is_read; reply text stays read-only through the API.
  const rewrite = await client
    .from("email_replies")
    .update({ body_text: "rewritten" })
    .eq("id", target.id)
    .select("id");
  assert.ok(rewrite.error, "a body update is refused");
  const unchanged = await service
    .from("email_replies")
    .select("body_text")
    .eq("id", target.id)
    .single();
  assert.equal(unchanged.error, null, String(unchanged.error));
  assert.equal(unchanged.data.body_text, "Thanks, that works.");

  const marked = await setReplyRead(client, tenantA.id, target.id, true);
  assert.equal(marked.ok, true, JSON.stringify(marked));
  assert.equal(marked.data, true);
  const afterMark = await listInboxReplies(client, tenantA.id);
  assert.equal(afterMark.ok, true);
  assert.equal(afterMark.data.find((row) => row.id === target.id).isRead, true);

  // A tenant A client cannot mark a tenant B reply.
  const otherRow = await service
    .from("email_replies")
    .select("id")
    .eq("provider_message_id", emailIdB)
    .single();
  const crossMark = await setReplyRead(client, tenantA.id, otherRow.data.id, true);
  assert.equal(crossMark.ok, true, JSON.stringify(crossMark));
  assert.equal(crossMark.data, false);

  // Staff in the same business cannot read replies.
  const staffClient = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const staffSigned = await staffClient.auth.signInWithPassword({
    email: staffA.email,
    password,
  });
  assert.equal(staffSigned.error, null, String(staffSigned.error));
  const staffDirect = await staffClient
    .from("email_replies")
    .select("id")
    .eq("tenant_id", tenantA.id);
  assert.equal(staffDirect.error, null, String(staffDirect.error));
  assert.equal(staffDirect.data.length, 0, "staff cannot read replies");
  const staffList = await listInboxReplies(staffClient, tenantA.id);
  assert.equal(staffList.ok, true, JSON.stringify(staffList));
  assert.equal(staffList.data.length, 0, "staff get no replies through the list");
  await staffClient.auth.signOut();

  await client.auth.signOut();
});
