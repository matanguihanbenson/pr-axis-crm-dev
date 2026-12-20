import { test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const component = readFileSync("components/client/EmailTemplatesWorkspace.tsx", "utf8");
const previewComponent = readFileSync(
  "components/client/email-templates/TemplatePreview.tsx",
  "utf8",
);
const guides = readFileSync("lib/guides-content.ts", "utf8");

test("the email builder lists supported merge fields and inserts at the cursor", () => {
  assert.match(component, /<h3 className="text-sm font-semibold text-ink">Merge fields<\/h3>/);
  assert.match(component, /MERGE_TAGS\.map/);
  assert.match(component, /\{tag\.label\}/);
  assert.match(component, /onClick=\{\(\) => insertTag\(tag\.tag\)\}/);
  assert.match(component, /insertMergeTag/);
  assert.match(component, /selectionStart/);
  assert.match(component, /setSelectionRange/);
  assert.match(component, /trackCaret\("subject"/);
});

test("the email builder previews the saved template with the Maria Santos sample", () => {
  assert.match(component, /emailSubjectCountLabel\(draft\.subject\)/);
  assert.match(component, /emailSubjectIsLong\(draft\.subject\)/);
  assert.match(component, /EMAIL_SUBJECT_HINT/);
  assert.match(component, /EMAIL_SUBJECT_LONG_NOTE/);
  assert.match(component, /const \[savedTemplate, setSavedTemplate\]/);
  assert.match(component, /draftFromTemplate\(savedTemplate\)/);
  assert.match(component, /previewEmailTemplateAction\(source\)/);
  assert.match(component, /<TemplatePreview/);
  assert.match(component, /selected=\{Boolean\(selectedId && savedTemplate\)\}/);
  assert.match(component, /bodyEmpty=\{Boolean\(savedTemplate && emailTemplateBodyIsEmpty\(savedTemplate\)\)\}/);
  assert.match(previewComponent, /title="Preview"/);
  assert.match(previewComponent, /Subject and body from the saved template\./);
  assert.match(previewComponent, /EMAIL_PREVIEW_SAMPLE_LINE/);
  assert.match(previewComponent, /emailPreviewMissingLine/);
  assert.match(previewComponent, /EMAIL_PREVIEW_EMPTY\.noSelection/);
  assert.match(previewComponent, /EMAIL_PREVIEW_EMPTY\.noBody/);
  assert.match(previewComponent, /EMAIL_PREVIEW_WIDTHS\.map/);
  assert.match(previewComponent, /option\.label/);
  assert.match(previewComponent, /aria-pressed=\{previewWidth === option\.id\}/);
  assert.match(previewComponent, /title="Email preview"/);
});

test("the email builder keeps specific loading toasts and existing send wording", () => {
  assert.match(component, /title: "Saving the email template\.\.\."/);
  assert.match(component, /title: "Deleting the email template\.\.\."/);
  assert.match(component, /title: "Sending the test email\.\.\."/);
  assert.match(component, /title: "Copying the template\.\.\."/);
  assert.match(component, /toast\.success\("Template saved"/);
  assert.match(component, /toast\.success\("Template deleted"/);
  assert.match(component, /toast\.success\("Test email sent"/);
  assert.match(component, /toast\.success\("Template copied"/);
  assert.match(component, /sendingDomainFallbackLine\(businessDomain\)/);

  const saveStart = component.indexOf("async function save()");
  const saveEnd = component.indexOf("async function sendTest()");
  const saveBlock = component.slice(saveStart, saveEnd);
  assert.ok(saveStart >= 0 && saveEnd > saveStart);
  assert.ok(
    saveBlock.indexOf("await saveEmailTemplateAction") <
      saveBlock.indexOf('toast.success("Template saved"'),
    "a save success toast waits for the server action",
  );

  const duplicateStart = component.indexOf("async function duplicateTemplate()");
  const duplicateEnd = component.indexOf("async function removeTemplate()", duplicateStart);
  const duplicateBlock = component.slice(duplicateStart, duplicateEnd);
  assert.ok(duplicateStart >= 0 && duplicateEnd > duplicateStart);
  assert.ok(
    duplicateBlock.indexOf("await duplicateEmailTemplateAction") <
      duplicateBlock.indexOf('toast.success("Template copied"'),
    "a copy success toast waits for the server action",
  );
  assert.match(duplicateBlock, /if \(!result\.ok\)/);
  assert.match(duplicateBlock, /setError\(result\.error\)/);

  const deleteStart = component.indexOf("async function removeTemplate()");
  const deleteEnd = component.indexOf("return (", deleteStart);
  const deleteBlock = component.slice(deleteStart, deleteEnd);
  assert.ok(deleteStart >= 0 && deleteEnd > deleteStart);
  assert.ok(
    deleteBlock.indexOf("await deleteEmailTemplateAction") <
      deleteBlock.indexOf('toast.success("Template deleted"'),
    "a delete success toast waits for the server action",
  );
});

test("client help includes the saved preview, duplicate and public booking wording", () => {
  const emailStart = guides.indexOf('slug: "email-templates"');
  assert.ok(emailStart > 0);
  const emailArticle = guides.slice(emailStart, guides.indexOf('slug: "fields"', emailStart));
  assert.match(emailArticle, /Merge fields/);
  assert.match(emailArticle, /Preview width/);
  assert.match(emailArticle, /Saving the email template\.\.\./);
  assert.match(emailArticle, /Deleting the email template\.\.\./);
  assert.match(emailArticle, /Copying the template\.\.\./);
  assert.match(emailArticle, /Duplicate template/);
  assert.match(emailArticle, /Sample details are used: Maria Santos, Northline Studio\./);
  assert.match(emailArticle, /No template selected\./);
  assert.match(emailArticle, /This template is empty\./);
  assert.match(emailArticle, /No value for/);
  assert.match(emailArticle, /Phone/);
  assert.match(emailArticle, /Desktop/);

  const bookingStart = guides.indexOf('slug: "booking-link"');
  assert.ok(bookingStart > 0);
  const bookingArticle = guides.slice(bookingStart, guides.indexOf('slug: "reviews"', bookingStart));
  assert.ok(
    bookingArticle.includes(
      "The booking link shows your business name, logo, visit length, timezone, and your available hours, and lists upcoming days off.",
    ),
  );
  assert.ok(
    bookingArticle.includes(
      "The confirmation shows the booked date and time in your business timezone.",
    ),
  );
});
