import { test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Modal } from "@/components/shared/Modal";

test("the phone Close button and Settings links keep their 44 px classes", () => {
  const html = renderToStaticMarkup(
    createElement(Modal, { open: true, onClose: () => {}, title: "Test" }, "Body"),
  );
  const close = html.match(/<button[^>]*aria-label="Close"[^>]*>/)?.[0] ?? "";
  assert.match(close, /class="[^"]*\bsize-11\b[^"]*\bsm:size-8\b/);
  const settings = readFileSync("app/(client)/settings/page.tsx", "utf8");
  const link = settings.match(/<a href=\{`#\$\{id\}`\}[^>]*>/)?.[0] ?? "";
  assert.match(link, /className="[^"]*\bmin-h-11\b[^"]*\bpy-2\b[^"]*\bsm:min-h-0\b/);
});
