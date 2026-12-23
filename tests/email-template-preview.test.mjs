import { test } from "bun:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TemplatePreview } from "@/components/client/email-templates/TemplatePreview";
import {
  EMAIL_PREVIEW_EMPTY,
  EMAIL_PREVIEW_SAMPLE_LINE,
  emailPreviewMissingLine,
} from "@/lib/email-templates";

const preview = {
  subject: "Hello Maria Santos from Northline Studio",
  text: "Hi Maria Santos from Northline Studio.",
  html: "<html><body><p>Hi Maria Santos from Northline Studio.</p></body></html>",
  unknownTags: ["{{unsubscribe}}"],
  missingFields: [{ tag: "{{business.phone}}", label: "Business phone" }],
};

test("the preview panel shows the heading, sample line, subject line and body frame", () => {
  const html = renderToStaticMarkup(
    createElement(TemplatePreview, {
      selected: true,
      bodyEmpty: false,
      preview,
      pending: false,
      error: null,
    }),
  );
  assert.match(html, />Preview</);
  assert.match(html, /Subject and body update as you edit\./);
  assert.ok(html.includes(EMAIL_PREVIEW_SAMPLE_LINE));
  assert.match(html, /Sample details are used: Maria Santos, Northline Studio\./);
  assert.match(html, /Subject: Hello Maria Santos from Northline Studio/);
  assert.match(html, /<iframe[^>]*title="Email preview"/);
  assert.match(html, /<iframe[^>]*sandbox="allow-same-origin"/);
  assert.match(html, /Phone/);
  assert.match(html, /Desktop/);
  assert.match(html, /aria-pressed="true"/);
  assert.match(html, /Unknown tags stay as typed: \{\{unsubscribe\}\}\./);
});

test("the preview panel shows one plain line when a merge field has no value", () => {
  const html = renderToStaticMarkup(
    createElement(TemplatePreview, {
      selected: true,
      bodyEmpty: false,
      preview,
      pending: false,
      error: null,
    }),
  );
  const line = emailPreviewMissingLine(preview.missingFields);
  assert.equal(
    line,
    "No value for Business phone ({{business.phone}}). It shows blank in the preview.",
  );
  assert.ok(html.includes(line));

  const noMissing = renderToStaticMarkup(
    createElement(TemplatePreview, {
      selected: true,
      bodyEmpty: false,
      preview: { ...preview, missingFields: [] },
      pending: false,
      error: null,
    }),
  );
  assert.equal(noMissing.includes("No value for"), false);
});

test("the preview panel shows the plain empty lines for no selection and an empty body", () => {
  const none = renderToStaticMarkup(
    createElement(TemplatePreview, {
      selected: false,
      bodyEmpty: false,
      preview: null,
      pending: false,
      error: null,
    }),
  );
  assert.ok(none.includes("No template selected."));
  assert.equal(none.includes(EMAIL_PREVIEW_SAMPLE_LINE), false);
  assert.equal(none.includes("Email preview"), false);

  const emptyBody = renderToStaticMarkup(
    createElement(TemplatePreview, {
      selected: true,
      bodyEmpty: true,
      preview: null,
      pending: false,
      error: null,
    }),
  );
  assert.ok(emptyBody.includes("This template is empty."));
  assert.ok(emptyBody.includes(EMAIL_PREVIEW_SAMPLE_LINE));
  assert.equal(emptyBody.includes("This template is empty."), true);
  assert.equal(emptyBody.includes("Email preview"), false);
  assert.equal(EMAIL_PREVIEW_EMPTY.noBody, "This template is empty.");
  assert.equal(EMAIL_PREVIEW_EMPTY.noSelection, "No template selected.");
});
