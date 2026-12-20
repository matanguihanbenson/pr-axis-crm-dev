import { test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const {
  EMAIL_IDENTITY_COPY,
  addSignatureToHtml,
  addSignatureToText,
  emailIdentitySchema,
  fromLinePreview,
  senderNameOrDefault,
} = await import("@/lib/email-identity");
const { applyEmailIdentity } = await import("@/lib/mail/identity");

const page = readFileSync("app/(client)/settings/emails/page.tsx", "utf8");
const card = readFileSync("components/client/EmailIdentityCard.tsx", "utf8");
const action = readFileSync("app/(client)/settings/emails/actions.ts", "utf8");
const send = readFileSync("lib/mail/send.ts", "utf8");
const migration = readFileSync("supabase/migrations/20261221010000_email_identity.sql", "utf8");

test("the sender name falls back to the business name", () => {
  assert.equal(senderNameOrDefault("", "Northline Studio"), "Northline Studio");
  assert.equal(senderNameOrDefault(null, "Northline Studio"), "Northline Studio");
  assert.equal(senderNameOrDefault("   ", "Northline Studio"), "Northline Studio");
  assert.equal(senderNameOrDefault("Maria Santos", "Northline Studio"), "Maria Santos");
});

test("an empty reply-to is allowed and a malformed address is refused", () => {
  assert.equal(emailIdentitySchema.safeParse({ senderName: "", replyTo: "", signature: "" }).success, true);
  assert.equal(
    emailIdentitySchema.safeParse({ senderName: "", replyTo: "maria@", signature: "" }).success,
    false,
  );
  const bad = emailIdentitySchema.safeParse({
    senderName: "",
    replyTo: "not an address",
    signature: "",
  });
  assert.equal(bad.success, false);
  assert.equal(bad.error.issues[0]?.message, "That does not look like an email address.");
  assert.equal(EMAIL_IDENTITY_COPY.invalidReplyTo, "That does not look like an email address.");
  assert.equal(
    emailIdentitySchema.safeParse({ senderName: "", replyTo: "maria@northline.studio", signature: "" })
      .success,
    true,
  );
});

test("the failure line and the staff line are plain", () => {
  assert.equal(EMAIL_IDENTITY_COPY.saveFailed, "The email settings were not saved.");
  assert.equal(EMAIL_IDENTITY_COPY.staffOnly, "Only the owner can change email settings.");
  assert.equal(EMAIL_IDENTITY_COPY.saving, "Saving the email settings...");
});

test("the preview shows the From line and the signature at the foot", () => {
  assert.equal(
    fromLinePreview("Maria Santos", "hello@northline.studio"),
    "Maria Santos <hello@northline.studio>",
  );
  assert.match(card, /fromLinePreview\(previewName, fromAddress\)/);
  assert.match(card, /label="Sender name"/);
  assert.match(card, /label="Reply-to address"/);
  assert.match(card, /label="Signature"/);
  assert.match(card, /Signature at the foot/);
});

test("the signature sits at the foot of the text and the HTML", () => {
  assert.equal(addSignatureToText("Hello there.\n", "Maria\nNorthline Studio"), "Hello there.\n\nMaria\nNorthline Studio");
  assert.equal(addSignatureToText("Hello there.", ""), "Hello there.");
  assert.equal(addSignatureToText("Hello there.", "  "), "Hello there.");
  const html = addSignatureToHtml("<p>Hello</p>", "Maria <Sales>");
  assert.match(html, /Maria &lt;Sales&gt;/);
  assert.match(html, /^<p>Hello<\/p>/);
});

test("outbound mail picks up the sender name and the signature", () => {
  const draft = {
    from: { address: "hello@northline.studio", name: "Northline Studio" },
    to: ["client@example.com"],
    subject: "Your quote",
    text: "Here is your quote.",
    html: "<p>Here is your quote.</p>",
  };
  const applied = applyEmailIdentity(
    draft,
    {
      business_name: "Northline Studio",
      email_sender_name: "Maria Santos",
      email_signature: "Maria\nNorthline Studio",
    },
    { signature: true },
  );
  assert.deepEqual(applied.from, {
    address: "hello@northline.studio",
    name: "Maria Santos",
  });
  assert.equal(applied.text, "Here is your quote.\n\nMaria\nNorthline Studio");
  assert.match(applied.html, /Maria<br>Northline Studio/);

  const reply = applyEmailIdentity(
    draft,
    {
      business_name: "Northline Studio",
      email_sender_name: "",
      email_signature: "Maria\nNorthline Studio",
    },
    { signature: false },
  );
  assert.deepEqual(reply.from, { address: "hello@northline.studio", name: "Northline Studio" });
  assert.equal(reply.text, draft.text);
  assert.equal(reply.html, draft.html);

  assert.match(send, /applyEmailIdentity\(intent\.draft/);
  assert.match(send, /email_reply_to/);
  assert.match(send, /signature: intent\.reason !== "reply" && intent\.reason !== "forward"/);
  assert.match(send, /\.select\("slug, business_name, email_sender_name, email_signature, email_reply_to"\)/);
});

test("only the owner saves the email settings", () => {
  assert.match(action, /export async function saveEmailIdentityAction/);
  assert.match(action, /can\(session\.data\.role, "settings\.write"\)/);
  assert.match(action, /EMAIL_IDENTITY_COPY\.staffOnly/);
  assert.match(action, /rpc\("save_email_identity"/);
  assert.match(page, /canWrite=\{can\(session\.data\.role, "settings\.write"\)\}/);
  assert.match(card, /type: "loading"/);
  assert.match(card, /EMAIL_IDENTITY_COPY\.saving/);
  assert.match(card, /toast\.success\(/);
  assert.match(card, /router\.refresh\(\)/);
});

test("the migration keeps the fields on the business row", () => {
  assert.match(migration, /add column if not exists email_sender_name text/);
  assert.match(migration, /add column if not exists email_reply_to text/);
  assert.match(migration, /add column if not exists email_signature text/);
  assert.match(migration, /security definer/);
  assert.match(migration, /app_current_role\(\) <> 'client_admin'/);
});
