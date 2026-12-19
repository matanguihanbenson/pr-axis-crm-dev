import { test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HeldMailBody } from "@/components/client/held-mail/HeldMailBody";
import { HELD_COPY } from "@/lib/mail/held";

const stored = {
  id: "00000000-0000-0000-0000-000000000001",
  status: "waiting",
  heldAt: "2026-12-12T12:00:00.000Z",
  handledAt: null,
  reasonText: "The mail service held this message and did not forward it.",
  recipient: "held@mail.example.test",
  sender: "customer@example.com",
  subject: "A script <script>window.__ran = true</script>",
  kind: "incoming",
  kindLabel: "Incoming email",
  bodyText:
    "Hello <script>window.__ran = true</script>\n<img src=x onerror=\"window.__ran = true\">\n<a href=\"https://evil.example\">click</a>\nhttps://evil.example/path",
};

test("held mail body is shown as text and a script inside it never runs", () => {
  const html = renderToStaticMarkup(
    createElement(HeldMailBody, { mail: stored, dateText: "12 Dec 2026, 12:00" }),
  );
  assert.equal(html.includes("<script"), false, "no script tag in the rendered body");
  assert.equal(html.includes("<img"), false, "no image tag from stored words");
  assert.equal(html.includes("<a "), false, "no link is built from stored words");
  assert.equal(
    html.includes("&lt;script&gt;window.__ran = true&lt;/script&gt;"),
    true,
    "the script source is shown as text",
  );
  assert.equal(html.includes("https://evil.example/path"), true);
  assert.equal(html.includes("window.__ran"), true, "the text is present, not executed");

  for (const file of [
    "components/client/held-mail/HeldMailBody.tsx",
    "components/client/held-mail/HeldMailList.tsx",
    "app/(client)/held-mail/page.tsx",
  ]) {
    const source = readFileSync(file, "utf8");
    assert.equal(source.includes("dangerouslySetInnerHTML"), false, `${file} renders no HTML`);
    assert.equal(source.includes("innerHTML"), false, `${file} sets no innerHTML`);
  }
});

test("a sending held body says it is going out and cannot be deleted", () => {
  const html = renderToStaticMarkup(
    createElement(HeldMailBody, {
      mail: { ...stored, status: "sending" },
      dateText: "12 Dec 2026, 12:00",
    }),
  );
  assert.equal(
    html.includes("This message is going out now. It cannot be deleted while it is sending."),
    true,
  );
});

test("Delete goes through the shared confirmation with its warning", () => {
  assert.equal(HELD_COPY.deleteConfirm, "Delete this message? It will not be sent.");
  assert.equal(HELD_COPY.deleteDescription, "This cannot be undone.");
  const source = readFileSync("components/client/held-mail/HeldMailList.tsx", "utf8");
  assert.match(source, /<ConfirmDialog[\s\S]*description=\{HELD_COPY\.deleteDescription\}/);
  assert.match(source, /onConfirm=\{async \(\) => \{[\s\S]*await remove\(confirmRow\)/);
  assert.match(source, /onClick=\{\(\) => setConfirmId\(row\.id\)\}/);
  assert.equal(
    source.includes("closeHeldMailAction"),
    true,
    "the delete action is imported and only called after the confirm",
  );
});

test("the held-mail view switcher and presses use the exact labels", () => {
  assert.equal(HELD_COPY.waiting, "Waiting");
  assert.equal(HELD_COPY.handled, "Handled");
  assert.equal(HELD_COPY.release, "Release");
  assert.equal(HELD_COPY.delete, "Delete");
  assert.equal(HELD_COPY.messageLabel, "Message");
  assert.equal(HELD_COPY.alreadyDeleted, "This message was already deleted.");
  assert.equal(HELD_COPY.alreadyGone, "This message has already gone.");
  assert.equal(HELD_COPY.sending, "Sending");
  assert.equal(HELD_COPY.alreadySending, "This message is going out. Wait a moment, then look again.");
  assert.equal(HELD_COPY.deleteWhileSending, "This message is going out and cannot be deleted.");
  assert.equal(
    HELD_COPY.sendingHint,
    "This message is going out now. It cannot be deleted while it is sending.",
  );
  const list = readFileSync("components/client/held-mail/HeldMailList.tsx", "utf8");
  assert.match(list, /HELD_COPY\.release/);
  assert.match(list, /HELD_COPY\.delete/);
  assert.match(list, /HELD_COPY\.messageLabel/);
  assert.match(list, /row\.status === "sending"\) return HELD_COPY\.sending/);
  assert.match(list, /row\.status === "sending" \? HELD_COPY\.sendingHint/);
  const body = readFileSync("components/client/held-mail/HeldMailBody.tsx", "utf8");
  assert.match(body, /HELD_COPY\.sendingHint/);
  const page = readFileSync("app/(client)/held-mail/page.tsx", "utf8");
  assert.match(page, /<ViewSwitcher/);
  assert.match(page, /HELD_COPY\.waiting/);
  assert.match(page, /HELD_COPY\.handled/);
});
