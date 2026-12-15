import { test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Modal } from "@/components/shared/Modal";

test("the phone Close button and Settings tabs keep their 44 px classes", () => {
  const html = renderToStaticMarkup(
    createElement(Modal, { open: true, onClose: () => {}, title: "Test" }, "Body"),
  );
  const close = html.match(/<button[^>]*aria-label="Close"[^>]*>/)?.[0] ?? "";
  assert.match(close, /class="[^"]*\bsize-11\b[^"]*\bsm:size-8\b/);
  const tabs = readFileSync("components/client/SettingsTabs.tsx", "utf8");
  assert.match(tabs, /overflow-x-auto/);
  assert.match(tabs, /touch-target shrink-0/);
});
