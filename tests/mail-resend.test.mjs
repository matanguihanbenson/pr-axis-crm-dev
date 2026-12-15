import { afterAll, test } from "bun:test";
import assert from "node:assert/strict";
import { buildOutboundMessage } from "@/lib/mail/outbound";
import { createResendProvider } from "@/lib/mail/providers/resend";

/**
 * The Resend adapter against a local fake of its HTTP shape. No real key and
 * no network: the key here is a dummy string.
 */

const KEY = "re_test_key_not_real";
const fixedDate = new Date("2026-12-11T12:00:00.000Z");
let seen = null;

const server = Bun.serve({
  port: 0,
  async fetch(request) {
    const path = new URL(request.url).pathname;
    if (path.endsWith("/fail")) {
      return Response.json({ message: "bad request" }, { status: 422 });
    }
    seen = {
      authorization: request.headers.get("authorization"),
      body: await request.json(),
    };
    return Response.json({ id: "re_provider_1" });
  },
});

const baseUrl = `http://127.0.0.1:${server.port}/emails`;

afterAll(() => {
  server.stop(true);
});

function message(autoSubmitted = false, attachments, html) {
  const built = buildOutboundMessage({
    from: { address: "shop@example.com", name: "Ana's Shop" },
    to: ["customer@example.com"],
    cc: ["owner@example.com"],
    subject: "Your booking",
    text: "Hello from the shop.",
    replyTo: "reply+aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa@mail.example.test",
    date: fixedDate,
    ...(autoSubmitted ? { autoSubmitted: true } : {}),
    ...(attachments ? { attachments } : {}),
    ...(html ? { html } : {}),
  });
  assert.equal(built.ok, true);
  return built.message;
}

test("the adapter sends the fields Resend takes and returns its id", async () => {
  const provider = createResendProvider({ apiKey: KEY, baseUrl });
  const result = await provider.send(message());

  assert.deepEqual(result, { ok: true, providerMessageId: "re_provider_1" });
  assert.equal(seen.authorization, `Bearer ${KEY}`);
  assert.equal(seen.body.from, `"Ana's Shop" <shop@example.com>`);
  assert.deepEqual(seen.body.to, ["customer@example.com"]);
  assert.deepEqual(seen.body.cc, ["owner@example.com"]);
  assert.equal(seen.body.subject, "Your booking");
  assert.equal(seen.body.text, "Hello from the shop.");
  assert.equal(
    seen.body.reply_to,
    "reply+aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa@mail.example.test",
  );
  assert.equal(JSON.stringify(result).includes(KEY), false, "the key is never in a result");
});

test("the adapter sends one attachment as base64 and leaves plain mail without the field", async () => {
  const provider = createResendProvider({ apiKey: KEY, baseUrl });
  const bytes = Buffer.from("%PDF-1.4\nnot a real pdf\n");
  const withPdf = await provider.send(
    message(false, [
      {
        filename: "INV-0042-Quinn-Buyer.pdf",
        contentType: "application/pdf",
        content: bytes,
      },
    ]),
  );
  assert.equal(withPdf.ok, true);
  assert.deepEqual(seen.body.attachments, [
    {
      filename: "INV-0042-Quinn-Buyer.pdf",
      content: bytes.toString("base64"),
      content_type: "application/pdf",
    },
  ]);
  assert.equal(seen.body.text, "Hello from the shop.");
  assert.equal(JSON.stringify(withPdf).includes(KEY), false);

  const plain = await provider.send(message());
  assert.equal(plain.ok, true);
  assert.equal("attachments" in seen.body, false, "plain mail keeps the same JSON shape");
  assert.equal("html" in seen.body, false, "plain mail sends no HTML field");
});

test("the adapter sends HTML beside text when the message has an alternative", async () => {
  const provider = createResendProvider({ apiKey: KEY, baseUrl });
  const result = await provider.send(message(false, undefined, "<p>Hello from the shop.</p>"));

  assert.equal(result.ok, true);
  assert.equal(seen.body.text, "Hello from the shop.");
  assert.equal(seen.body.html, "<p>Hello from the shop.</p>");
  assert.equal(JSON.stringify(result).includes(KEY), false);
});

test("a provider refusal comes back as a reason, not a throw", async () => {
  const provider = createResendProvider({ apiKey: KEY, baseUrl: `${baseUrl}/fail` });
  const result = await provider.send(message());

  assert.equal(result.ok, false);
  assert.equal(result.reason, "http_422");
  assert.equal(result.status, 422);
  assert.equal(JSON.stringify(result).includes(KEY), false);
});

test("a forwarded message carries Auto-Submitted through the adapter", async () => {
  const provider = createResendProvider({ apiKey: KEY, baseUrl });
  const result = await provider.send(message(true));

  assert.equal(result.ok, true);
  assert.deepEqual(seen.body.headers, { "Auto-Submitted": "auto-forwarded" });
});

test("a network failure comes back as a reason, not a throw", async () => {
  const provider = createResendProvider({
    apiKey: KEY,
    baseUrl: "http://127.0.0.1:1/emails",
    timeoutMs: 1000,
  });
  const result = await provider.send(message());

  assert.equal(result.ok, false);
  assert.equal(result.reason, "network");
  assert.equal(JSON.stringify(result).includes(KEY), false);
});
