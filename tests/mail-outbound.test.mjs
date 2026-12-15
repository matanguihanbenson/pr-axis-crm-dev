import { test } from "bun:test";
import assert from "node:assert/strict";
import { encodeSubject } from "@/lib/mail/headers";
import { buildOutboundMessage } from "@/lib/mail/outbound";
import { FORWARD_ADDRESS_REFUSAL, planForward } from "@/lib/mail/forward";
import { planReply, replyAddressFor } from "@/lib/mail/reply";

/**
 * The header clean and the one builder. Each refusal fails if its clean is
 * removed, and the exact-bytes case fails if a header line changes.
 */

const fixedDate = new Date("2026-12-11T12:00:00.000Z");
const from = { address: "alice@example.com", name: "Alice" };

const base = {
  from,
  to: ["bob@example.com"],
  subject: "Hello Bob",
  text: "Hello Bob.",
  date: fixedDate,
};

test("a subject with a line break is refused", () => {
  assert.deepEqual(encodeSubject("Hello\r\nBcc: eve@example.com"), {
    ok: false,
    reason: "newline",
  });
  const built = buildOutboundMessage({
    ...base,
    subject: "Hello\nBcc: eve@example.com",
  });
  assert.deepEqual(built, { ok: false, reason: "newline" });
});

test("a display name with a line break is refused", () => {
  const built = buildOutboundMessage({
    ...base,
    from: { address: "alice@example.com", name: "Alice\r\nBcc: eve@example.com" },
  });
  assert.deepEqual(built, { ok: false, reason: "name_newline" });
});

test("a recipient with a line break is refused", () => {
  const built = buildOutboundMessage({
    ...base,
    to: ["bob@example.com\r\nBcc: eve@example.com"],
  });
  assert.deepEqual(built, { ok: false, reason: "newline" });
});

test("a value that could start a new header is refused", () => {
  assert.deepEqual(encodeSubject(" Bcc: eve@example.com"), {
    ok: false,
    reason: "header_start",
  });
  assert.deepEqual(encodeSubject(":Bcc: eve@example.com"), {
    ok: false,
    reason: "header_start",
  });
});

test("a display name that hides a second address is refused", () => {
  const built = buildOutboundMessage({
    ...base,
    to: ['"Bob" <bob@example.com>, eve@example.com'],
  });
  assert.deepEqual(built, { ok: false, reason: "display_name" });

  const named = buildOutboundMessage({
    ...base,
    to: ['"bob@example.com, eve@example.com" <x@example.com>'],
  });
  assert.deepEqual(named, { ok: false, reason: "display_name" });
});

test("bcc and cc inside a recipient are refused, they are not parsed", () => {
  assert.deepEqual(buildOutboundMessage({ ...base, to: ["bcc: eve@example.com"] }), {
    ok: false,
    reason: "colon",
  });
  assert.deepEqual(buildOutboundMessage({ ...base, to: ["bob@example.com", ""] }), {
    ok: false,
    reason: "empty",
  });
});

test("cc and bcc are written only when the caller names them", () => {
  const plain = buildOutboundMessage(base);
  assert.equal(plain.ok, true);
  assert.doesNotMatch(plain.message.raw, /^Cc:/m);
  assert.doesNotMatch(plain.message.raw, /^Bcc:/m);

  const named = buildOutboundMessage({
    ...base,
    cc: ["carol@example.com"],
    bcc: ["dave@example.com"],
  });
  assert.equal(named.ok, true);
  assert.match(named.message.raw, /\r\nCc: carol@example\.com\r\n/);
  assert.match(named.message.raw, /\r\nBcc: dave@example\.com\r\n/);
});

test("a non-ASCII subject is encoded, not passed raw", () => {
  const encoded = encodeSubject("Gr\u00fc\u00dfe aus M\u00fcnchen");
  assert.equal(encoded.ok, true);
  assert.match(encoded.value, /^=\?UTF-8\?B\?/);
  const payload = encoded.value.slice("=?UTF-8?B?".length, -"?=".length);
  assert.equal(Buffer.from(payload, "base64").toString("utf8"), "Gr\u00fc\u00dfe aus M\u00fcnchen");

  const built = buildOutboundMessage({ ...base, subject: "Gr\u00fc\u00dfe" });
  assert.equal(built.ok, true);
  assert.doesNotMatch(built.message.raw, /Gr\u00fc\u00dfe/);
  assert.match(built.message.raw, /\r\nSubject: =\?UTF-8\?B\?/);
});

test("a valid message comes out byte for byte", () => {
  const built = buildOutboundMessage(base);
  assert.equal(built.ok, true);
  assert.equal(
    built.message.raw,
    "From: \"Alice\" <alice@example.com>\r\n" +
      "To: bob@example.com\r\n" +
      "Subject: Hello Bob\r\n" +
      "Date: Fri, 11 Dec 2026 12:00:00 GMT\r\n" +
      "MIME-Version: 1.0\r\n" +
      "Content-Type: text/plain; charset=utf-8\r\n" +
      "Content-Transfer-Encoding: 8bit\r\n" +
      "\r\n" +
      "Hello Bob.",
  );
});

test("an HTML alternative goes out as multipart/alternative with plain text first", () => {
  const built = buildOutboundMessage({
    ...base,
    html: "<p>Hello <b>Bob</b>.</p>",
  });
  assert.equal(built.ok, true);
  assert.equal(built.message.html, "<p>Hello <b>Bob</b>.</p>");
  assert.match(built.message.raw, /Content-Type: multipart\/alternative; boundary="pr-axis-[0-9a-f]+"/);
  assert.ok(
    built.message.raw.indexOf("Content-Type: text/plain; charset=utf-8") <
      built.message.raw.indexOf("Content-Type: text/html; charset=utf-8"),
    "the plain version comes first",
  );
  assert.ok(built.message.raw.includes("Hello Bob."));
  assert.ok(built.message.raw.includes("<p>Hello <b>Bob</b>.</p>"));
});

test("HTML with attachments nests the alternative inside multipart/mixed", () => {
  const built = buildOutboundMessage({
    ...base,
    html: "<p>See the attached PDF.</p>",
    attachments: [
      {
        filename: "note.txt",
        contentType: "text/plain",
        content: Buffer.from("attached"),
      },
    ],
  });
  assert.equal(built.ok, true);
  assert.match(built.message.raw, /Content-Type: multipart\/mixed; boundary="pr-axis-[0-9a-f]+"/);
  assert.match(built.message.raw, /Content-Type: multipart\/alternative; boundary="pr-axis-[0-9a-f]+"/);
  assert.ok(built.message.raw.includes("<p>See the attached PDF.</p>"));
  assert.ok(built.message.raw.includes("Content-Disposition: attachment; filename=\"note.txt\""));
});

test("an empty HTML alternative is refused", () => {
  assert.deepEqual(buildOutboundMessage({ ...base, html: "  " }), { ok: false, reason: "body" });
});

test("the forward path builds only a forwarded row to a listed address and cleans the subject", () => {
  const forwarded = {
    state: "forwarded",
    subject: "Quote",
    body_text: "Body",
    sender: "bob@example.com",
  };
  const planned = planForward({
    row: forwarded,
    from,
    to: ["carol@example.com"],
    allowed: ["carol@example.com"],
    date: fixedDate,
  });
  assert.equal(planned.ok, true);
  const built = buildOutboundMessage(planned.draft);
  assert.equal(built.ok, true);
  assert.match(built.message.raw, /^Subject: Fwd: Quote\r\n/m);
  assert.match(built.message.raw, /^Auto-Submitted: auto-forwarded\r\n/m);
  assert.equal(built.message.headers["Auto-Submitted"], "auto-forwarded");
  assert.equal(FORWARD_ADDRESS_REFUSAL, "Add this address before you forward to it.");

  const unlisted = planForward({
    row: forwarded,
    from,
    to: ["stranger@example.com"],
    allowed: ["carol@example.com"],
    date: fixedDate,
  });
  assert.deepEqual(unlisted, { ok: false, reason: "address_not_allowed" });

  const noList = planForward({
    row: forwarded,
    from,
    to: ["carol@example.com"],
    date: fixedDate,
  });
  assert.deepEqual(noList, { ok: false, reason: "address_not_allowed" });

  const quarantined = planForward({
    row: { ...forwarded, state: "quarantined", subject: "Quote\r\nBcc: eve@example.com" },
    from,
    to: ["carol@example.com"],
    allowed: ["carol@example.com"],
    date: fixedDate,
  });
  assert.deepEqual(quarantined, { ok: false, reason: "not_forwarded" });
});

test("the reply path runs the loop guard and uses only the stored sender", () => {
  process.env.MAIL_REPLY_DOMAIN = "mail.example.test";
  const row = {
    tenant_id: "tenant-1",
    state: "forwarded",
    subject: "Quote",
    body_text: "Body",
    thread_key: "thread-1",
  };
  const verified = {
    tenantId: "tenant-1",
    threadKey: "thread-1",
    address: "bob@example.com",
    verifiedAt: "2026-12-11T10:00:00.000Z",
  };
  const token = "a".repeat(32);

  const auto = planReply({
    row,
    from,
    verified,
    text: "Hi",
    autoSubmitted: "auto-replied",
    date: fixedDate,
  });
  assert.deepEqual(auto, { ok: false, reason: "auto_submitted" });
  const autoForwarded = planReply({
    row,
    from,
    verified,
    text: "Hi",
    autoSubmitted: "auto-forwarded",
    date: fixedDate,
  });
  assert.deepEqual(autoForwarded, { ok: false, reason: "auto_submitted" });

  const capped = planReply({
    row,
    from,
    verified,
    text: "Hi",
    lastReplyAt: "2026-12-11T11:00:00.000Z",
    date: fixedDate,
  });
  assert.deepEqual(capped, { ok: false, reason: "reply_cap" });

  const planned = planReply({
    row,
    from,
    verified,
    text: "Hi Bob.",
    lastReplyAt: "2026-12-10T11:00:00.000Z",
    date: fixedDate,
  });
  assert.equal(planned.ok, true);

  const built = buildOutboundMessage({
    ...planned.draft,
    replyTo: replyAddressFor(token) ?? undefined,
  });
  assert.equal(built.ok, true);
  assert.match(built.message.raw, /^To: bob@example\.com\r\n/m);
  assert.match(built.message.raw, /^Reply-To: reply\+a{32}@mail\.example\.test\r\n/m);
});

test("one attachment becomes a multipart letter and plain mail keeps its exact bytes", () => {
  const bytes = Buffer.from("%PDF-1.4\nnot a real pdf\n");
  const built = buildOutboundMessage({
    ...base,
    attachments: [
      {
        filename: "INV-0042-Quinn-Buyer.pdf",
        contentType: "application/pdf",
        content: bytes,
      },
    ],
  });
  assert.equal(built.ok, true);
  const raw = built.message.raw;
  assert.match(raw, /^Content-Type: multipart\/mixed; boundary="pr-axis-[0-9a-f]{24}"\r$/m);
  assert.match(raw, /Content-Type: application\/pdf; name="INV-0042-Quinn-Buyer\.pdf"\r$/m);
  assert.match(raw, /Content-Disposition: attachment; filename="INV-0042-Quinn-Buyer\.pdf"\r$/m);
  assert.match(raw, /Content-Transfer-Encoding: base64\r$/m);
  assert.ok(raw.includes(bytes.toString("base64").slice(0, 16)), "the PDF bytes are base64 in the MIME");
  assert.equal(built.message.attachments.length, 1);
  assert.equal(built.message.attachments[0].filename, "INV-0042-Quinn-Buyer.pdf");
  assert.equal(built.message.attachments[0].contentType, "application/pdf");
  assert.deepEqual(Buffer.from(built.message.attachments[0].content), bytes);

  const plain = buildOutboundMessage(base);
  assert.equal(plain.ok, true);
  assert.equal(plain.message.attachments.length, 0);
  assert.equal(
    plain.message.raw,
    "From: \"Alice\" <alice@example.com>\r\n" +
      "To: bob@example.com\r\n" +
      "Subject: Hello Bob\r\n" +
      "Date: Fri, 11 Dec 2026 12:00:00 GMT\r\n" +
      "MIME-Version: 1.0\r\n" +
      "Content-Type: text/plain; charset=utf-8\r\n" +
      "Content-Transfer-Encoding: 8bit\r\n" +
      "\r\n" +
      "Hello Bob.",
  );

  assert.deepEqual(
    buildOutboundMessage({
      ...base,
      attachments: [{ filename: "bad\r\nX.pdf", contentType: "application/pdf", content: bytes }],
    }),
    { ok: false, reason: "attachment" },
  );
  assert.deepEqual(
    buildOutboundMessage({
      ...base,
      attachments: [{ filename: "empty.pdf", contentType: "application/pdf", content: new Uint8Array() }],
    }),
    { ok: false, reason: "attachment" },
  );
  assert.deepEqual(
    buildOutboundMessage({
      ...base,
      attachments: [{ filename: "x.pdf", contentType: "bad type", content: bytes }],
    }),
    { ok: false, reason: "attachment" },
  );
});

test("there is no path around the clean for a forged subject or recipient", () => {
  const injection = buildOutboundMessage({
    ...base,
    subject: "Hi\r\nBcc: eve@example.com",
    to: ["bob@example.com\r\nCc: eve@example.com"],
  });
  assert.equal(injection.ok, false);

  const clean = buildOutboundMessage({ ...base, subject: "Bcc: this is text" });
  assert.equal(clean.ok, true);
  assert.equal(clean.message.raw.split("\r\n").filter((line) => line.startsWith("Bcc:")).length, 0);
});
