import { test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const component = readFileSync("components/client/EmailTemplatesWorkspace.tsx", "utf8");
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

test("the email builder shows the subject helper, preview widths and plain empty states", () => {
  assert.match(component, /emailSubjectCountLabel\(draft\.subject\)/);
  assert.match(component, /emailSubjectIsLong\(draft\.subject\)/);
  assert.match(component, /EMAIL_SUBJECT_HINT/);
  assert.match(component, /EMAIL_SUBJECT_LONG_NOTE/);
  assert.match(component, /EMAIL_PREVIEW_WIDTHS\.map/);
  assert.match(component, /option\.label/);
  assert.match(component, /aria-pressed=\{previewWidth === option\.id\}/);
  assert.match(component, /EMAIL_PREVIEW_EMPTY\.noSubject/);
  assert.match(component, /EMAIL_PREVIEW_EMPTY\.noBody/);
  assert.match(component, /EMAIL_PREVIEW_EMPTY\.noSampleContact/);
  assert.match(component, /SAMPLE_CUSTOMER/);
  assert.match(component, /Filled with \$\{sampleName\} and your saved business facts/);
});

test("the email builder keeps specific loading toasts and existing send wording", () => {
  assert.match(component, /title: "Saving the email template\.\.\."/);
  assert.match(component, /title: "Deleting the email template\.\.\."/);
  assert.match(component, /title: "Sending the test email\.\.\."/);
  assert.match(component, /toast\.success\("Template saved"/);
  assert.match(component, /toast\.success\("Template deleted"/);
  assert.match(component, /toast\.success\("Test email sent"/);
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

test("client help includes the email builder controls and public booking wording", () => {
  const emailStart = guides.indexOf('slug: "email-templates"');
  assert.ok(emailStart > 0);
  const emailArticle = guides.slice(emailStart, guides.indexOf('slug: "fields"', emailStart));
  assert.match(emailArticle, /Merge fields/);
  assert.match(emailArticle, /Preview width/);
  assert.match(emailArticle, /Saving the email template\.\.\./);
  assert.match(emailArticle, /Deleting the email template\.\.\./);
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
