import { test } from "bun:test";
import assert from "node:assert/strict";
import { renderMailText } from "@/lib/mail/render-text";

test("line endings become one newline and blank runs are capped", () => {
  const rendered = renderMailText("Hello\r\n\r\n\r\n\r\nBob\rLast");
  assert.deepEqual(rendered, { text: "Hello\n\nBob\nLast", truncated: false });
});

test("control characters are dropped, tab and newline stay", () => {
  const rendered = renderMailText("A\u0000B\u0007C\tD\nE\u009bF");
  assert.deepEqual(rendered, { text: "ABC\tD\nEF", truncated: false });
});

test("markup stays literal, it is never parsed", () => {
  const rendered = renderMailText('<img src="https://example.com/x.png"><script>alert(1)</script>');
  assert.equal(rendered.text, '<img src="https://example.com/x.png"><script>alert(1)</script>');
});

test("a long body is cut at the limit and marked truncated", () => {
  const rendered = renderMailText("a".repeat(25), 10);
  assert.deepEqual(rendered, { text: "a".repeat(10), truncated: true });
});

test("a cut never splits a surrogate pair", () => {
  const rendered = renderMailText(`${"a".repeat(9)}😀`, 10);
  assert.equal(rendered.text, "a".repeat(9));
  assert.equal(rendered.truncated, true);
});

test("an empty body renders as empty text", () => {
  assert.deepEqual(renderMailText("  \r\n "), { text: "", truncated: false });
});
