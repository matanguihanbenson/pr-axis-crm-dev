import { test } from "bun:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Button } from "@/components/ui/Button";

/**
 * A form on this app submits through its own Button, so the shared wrapper must
 * hand the native submit type to the button element. A wrapper that swallows
 * `type` leaves a form that only `requestSubmit()` can send, which is not a
 * path a person has.
 */
function renderForm(props) {
  return renderToStaticMarkup(
    createElement(
      "form",
      { action: "" },
      createElement(Button, { ...props, variant: "primary" }, "Sign in"),
    ),
  );
}

test("the shared Button renders a submit button inside a form", () => {
  const html = renderForm({ type: "submit" });
  assert.match(html, /<button[^>]*type="submit"/);
  assert.match(html, />Sign in</);
});

test("a shared Button with no type never submits the form", () => {
  const html = renderForm({});
  assert.doesNotMatch(html, /type="submit"/);
});

test("a shared Button with an href is a link, not a submit button", () => {
  const html = renderForm({ href: "/dashboard" });
  assert.match(html, /<a[^>]+href="\/dashboard"/);
  assert.doesNotMatch(html, /type="submit"/);
});
