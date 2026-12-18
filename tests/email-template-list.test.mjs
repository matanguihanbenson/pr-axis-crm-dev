import { test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  EMAIL_TEMPLATE_EMPTY,
  emailTemplateEditedLabel,
  emailTemplateEmptyLine,
  emailTemplateKindOptions,
  filterEmailTemplates,
} from "@/lib/email-template-list";

const templates = [
  {
    id: "one",
    name: "Winter follow-up",
    kind: "general",
    subject: "A warm note from {{business.name}}",
    updatedAt: "2026-12-18T01:00:00Z",
  },
  {
    id: "two",
    name: "Invoice reminder",
    kind: "invoice",
    subject: "Your invoice is ready",
    updatedAt: "2026-12-17T01:00:00Z",
  },
  {
    id: "three",
    name: "Receipt note",
    kind: "receipt",
    subject: "Thank you for your payment",
    updatedAt: "2026-12-16T01:00:00Z",
  },
];

test("template search matches name and subject without case", () => {
  assert.deepEqual(
    filterEmailTemplates(templates, { query: "winter" }).map((template) => template.id),
    ["one"],
  );
  assert.deepEqual(
    filterEmailTemplates(templates, { query: "INVOICE IS READY" }).map((template) => template.id),
    ["two"],
  );
  assert.deepEqual(
    filterEmailTemplates(templates, { query: "nothing here" }).map((template) => template.id),
    [],
  );
});

test("the kind filter shows only the kinds present and follows the kind order", () => {
  assert.deepEqual(emailTemplateKindOptions(templates), [
    { value: "general", label: "General message" },
    { value: "receipt", label: "Payment receipt" },
    { value: "invoice", label: "Invoice email" },
  ]);
  assert.deepEqual(
    filterEmailTemplates(templates, { kind: "invoice" }).map((template) => template.id),
    ["two"],
  );
  assert.deepEqual(
    filterEmailTemplates(templates, { query: "template", kind: "general" }).map((template) => template.id),
    [],
  );
});

test("the list count, edited line and empty lines use plain words", () => {
  assert.equal(EMAIL_TEMPLATE_EMPTY.search, "No templates match that search.");
  assert.equal(emailTemplateEmptyLine({ total: 0 }), EMAIL_TEMPLATE_EMPTY.none);
  assert.equal(
    emailTemplateEmptyLine({ total: 3, query: "none" }),
    "No templates match that search.",
  );
  assert.equal(emailTemplateEmptyLine({ total: 3, kind: "invoice" }), EMAIL_TEMPLATE_EMPTY.kind);
  assert.equal(emailTemplateEditedLabel(new Date().toISOString()), "Edited just now");
  assert.match(emailTemplateEditedLabel("2026-01-01T00:00:00Z"), /^Edited /);
});

test("the Templates page uses the list count, search, kind filter and 44 px rows", () => {
  const list = readFileSync("components/client/email-templates/TemplateList.tsx", "utf8");
  const workspace = readFileSync("components/client/EmailTemplatesWorkspace.tsx", "utf8");

  assert.match(list, /listCountLine\(/);
  assert.match(list, /label="Search templates"/);
  assert.match(list, /placeholder="Template name or subject"/);
  assert.match(list, /label="Template kind"/);
  assert.match(list, /All kinds/);
  assert.match(list, /template\.subject/);
  assert.match(list, /EMAIL_TEMPLATE_KIND_LABELS/);
  assert.match(list, /emailTemplateEditedLabel/);
  assert.match(list, /touch-target/);
  assert.match(list, /onClick=\{\(\) => onSelect\(template\)\}/);
  assert.match(list, /emailTemplateEmptyLine/);
  assert.match(workspace, /<TemplateList/);
  assert.match(workspace, /onSelect=\{selectTemplate\}/);
  assert.match(workspace, /onCreate=\{startNew\}/);
});
