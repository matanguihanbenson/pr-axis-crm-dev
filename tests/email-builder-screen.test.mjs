import { test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const component = readFileSync("components/client/EmailTemplatesWorkspace.tsx", "utf8");
const previewComponent = readFileSync(
  "components/client/email-templates/TemplatePreview.tsx",
  "utf8",
);
const sectionsComponent = readFileSync(
  "components/client/email-templates/EmailSettingsSections.tsx",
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

test("the email builder has a palette, drag handles and a block edit panel", () => {
  assert.match(component, /EMAIL_BLOCK_TYPES\.map/);
  assert.match(component, /Add \$\{label\} block/);
  assert.match(component, /onPointerDown=/);
  assert.match(component, /onPointerMove=\{onDragMove\}/);
  assert.match(component, /onPointerUp=\{onDragEnd\}/);
  assert.match(component, /onPointerCancel=\{onDragCancel\}/);
  assert.match(component, /setPointerCapture/);
  assert.match(component, /data-email-block-card/);
  assert.match(component, /data-email-drop-line/);
  assert.match(component, /aria-label=\{`Drag \$\{label\}`\}/);
  assert.match(component, /aria-label=\{`Move \$\{label\} up`\}/);
  assert.match(component, /aria-label=\{`Move \$\{label\} down`\}/);
  assert.match(component, /aria-label=\{`Remove \$\{label\}`\}/);
  assert.match(component, /title="Edit block"/);
  assert.match(component, /label="Heading text"/);
  assert.match(component, /label="Text"/);
  assert.match(component, /label="Button label"/);
  assert.match(component, /label="Button link"/);
  assert.match(component, /label="Footer"/);
  assert.match(component, /min-h-11/);
  assert.match(component, /size-11/);
  assert.match(component, /touch-none/);
});

test("the email builder edits image and spacer blocks with touch and keyboard controls", () => {
  assert.match(component, /EMAIL_IMAGE_COPY\.chooseImage/);
  assert.match(component, /type="file"/);
  assert.match(component, /accept=\{EMAIL_IMAGE_ACCEPT\}/);
  assert.match(component, /uploadEmailImageAction\(form\)/);
  assert.match(component, /label=\{EMAIL_IMAGE_COPY\.altLabel\}/);
  assert.match(component, /label=\{EMAIL_IMAGE_COPY\.widthLabel\}/);
  assert.match(component, /EMAIL_IMAGE_WIDTHS\.map/);
  assert.match(component, /label=\{EMAIL_IMAGE_COPY\.linkLabel\}/);
  assert.match(component, /label=\{EMAIL_IMAGE_COPY\.sizeLabel\}/);
  assert.match(component, /EMAIL_SPACER_SIZES\.map/);
  assert.match(component, /EMAIL_IMAGE_COPY\.missing/);
  assert.match(component, /EMAIL_IMAGE_COPY\.noImage/);
  assert.match(component, /onError=/);
  assert.match(component, /EMAIL_BLOCK_LABELS/);
  assert.match(component, /focus-within:ring-2/);
});

test("the page puts Sender, Templates and Recap in order as clear sections", () => {
  assert.match(sectionsComponent, /id: "sender"/);
  assert.match(sectionsComponent, /id: "templates"/);
  assert.match(sectionsComponent, /id: "recap"/);
  assert.ok(
    sectionsComponent.indexOf('id: "sender"') < sectionsComponent.indexOf('id: "templates"') &&
      sectionsComponent.indexOf('id: "templates"') < sectionsComponent.indexOf('id: "recap"'),
  );
  assert.match(sectionsComponent, /role="tablist"/);
  assert.match(sectionsComponent, /role="tab"/);
  assert.match(sectionsComponent, /role="tabpanel"/);
  assert.match(sectionsComponent, /hidden=\{active !== tab\.id\}/);
  assert.match(sectionsComponent, /useState<EmailSettingsTab>\("templates"\)/);
});

test("the email builder previews the live draft with the Maria Santos sample", () => {
  assert.match(component, /emailSubjectCountLabel\(draft\.subject\)/);
  assert.match(component, /emailSubjectIsLong\(draft\.subject\)/);
  assert.match(component, /EMAIL_SUBJECT_HINT/);
  assert.match(component, /EMAIL_SUBJECT_LONG_NOTE/);
  assert.match(component, /const \[draft, setDraft\]/);
  assert.match(component, /const source = draft/);
  assert.match(component, /previewEmailTemplateAction\(source\)/);
  assert.match(component, /\}, \[draft\]\);/);
  assert.match(component, /<TemplatePreview\s+selected/);
  assert.match(component, /bodyEmpty=\{emailTemplateBodyIsEmpty\(draft\)\}/);
  assert.match(component, /onSelectBlock=/);
  assert.match(previewComponent, /title="Preview"/);
  assert.match(previewComponent, /Subject and body update as you edit\./);
  assert.match(previewComponent, /EMAIL_PREVIEW_SAMPLE_LINE/);
  assert.match(previewComponent, /emailPreviewMissingLine/);
  assert.match(previewComponent, /EMAIL_PREVIEW_EMPTY\.noSelection/);
  assert.match(previewComponent, /EMAIL_PREVIEW_EMPTY\.noBody/);
  assert.match(previewComponent, /EMAIL_PREVIEW_WIDTHS\.map/);
  assert.match(previewComponent, /option\.label/);
  assert.match(previewComponent, /aria-pressed=\{previewWidth === option\.id\}/);
  assert.match(previewComponent, /title="Email preview"/);
  assert.match(previewComponent, /sandbox="allow-same-origin"/);
  assert.match(previewComponent, /onSelectBlock/);
  assert.match(previewComponent, /attachPreviewClicks/);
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

test("client help includes the drag and drop builder, edit panel, live preview and duplicate wording", () => {
  const emailStart = guides.indexOf('slug: "email-templates"');
  assert.ok(emailStart > 0);
  const emailArticle = guides.slice(emailStart, guides.indexOf('slug: "fields"', emailStart));
  assert.match(emailArticle, /Sender/);
  assert.match(emailArticle, /Templates/);
  assert.match(emailArticle, /Recap/);
  assert.match(emailArticle, /Drag a block/);
  assert.match(emailArticle, /Edit block/);
  assert.match(emailArticle, /Merge fields/);
  assert.match(emailArticle, /Preview width/);
  assert.match(emailArticle, /Subject and body update as you edit\./);
  assert.match(emailArticle, /Saving the email template\.\.\./);
  assert.match(emailArticle, /Deleting the email template\.\.\./);
  assert.match(emailArticle, /Copying the template\.\.\./);
  assert.match(emailArticle, /Duplicate template/);
  assert.match(emailArticle, /Sample details are used: Maria Santos, Northline Studio\./);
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
