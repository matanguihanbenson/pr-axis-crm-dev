"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  Mail,
  Plus,
  Save,
  Send,
  Trash2,
} from "lucide-react";
import {
  deleteEmailTemplateAction,
  previewEmailTemplateAction,
  saveEmailTemplateAction,
  sendEmailTemplateTestAction,
} from "@/app/(client)/settings/emails/actions";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { EmptyState } from "@/components/shared/EmptyState";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Input, Select, Textarea } from "@/components/ui/Input";
import {
  EMAIL_FONTS,
  EMAIL_TEMPLATE_KINDS,
  EMAIL_TEMPLATE_KIND_LABELS,
  MERGE_TAGS,
  SAMPLE_CUSTOMER,
  SAMPLE_TEMPLATES,
  draftFromTemplate,
  emailTemplatePreviewSchema,
  newEmailTemplateDraft,
  sendingDomainFallbackLine,
  type EmailBlock,
  type EmailBlockType,
  type EmailBusinessFacts,
  type EmailTemplateDraft,
  type EmailTemplateRecord,
  type SampleEmailTemplate,
} from "@/lib/email-templates";
import { formatRelative } from "@/lib/utils/format";

const BLOCK_LABELS: Record<EmailBlockType, string> = {
  heading: "Heading",
  text: "Text",
  button: "Button",
  logo: "Logo",
  divider: "Divider",
  footer: "Footer",
};

const KIND_OPTIONS = EMAIL_TEMPLATE_KINDS.map((kind) => ({
  value: kind,
  label: EMAIL_TEMPLATE_KIND_LABELS[kind],
}));

const FONT_OPTIONS = EMAIL_FONTS.map((font) => ({ value: font.id, label: font.label }));

function newBlock(type: EmailBlockType): EmailBlock {
  if (type === "heading") return { type, text: "A heading" };
  if (type === "text") return { type, text: "Write your message here." };
  if (type === "button") return { type, label: "Open the link", url: "https://" };
  if (type === "footer") return { type, text: "You received this message from {{business.name}}." };
  return { type };
}

export function EmailTemplatesWorkspace({
  templates,
  canWrite,
  business,
  senderEmail,
  defaultAccentColor,
  sendingDomainVerified,
  businessDomain,
}: {
  templates: EmailTemplateRecord[];
  canWrite: boolean;
  business: EmailBusinessFacts;
  senderEmail: string;
  defaultAccentColor: string;
  sendingDomainVerified: boolean;
  businessDomain: string | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const [selectedId, setSelectedId] = useState<string | null>(templates[0]?.id ?? null);
  const [draft, setDraft] = useState<EmailTemplateDraft>(() =>
    templates[0] ? draftFromTemplate(templates[0]) : newEmailTemplateDraft(defaultAccentColor),
  );
  const [preview, setPreview] = useState<{
    subject: string;
    html: string;
    unknownTags: string[];
  } | null>(null);
  const [previewPending, setPreviewPending] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [savePending, setSavePending] = useState(false);
  const [testPending, setTestPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [pendingSample, setPendingSample] = useState<SampleEmailTemplate | null>(null);
  const [lastField, setLastField] = useState<string | null>(null);
  const previewRequest = useRef(0);

  useEffect(() => {
    const parsed = emailTemplatePreviewSchema.safeParse(draft);
    if (!parsed.success) {
      setPreviewPending(false);
      setPreviewError(parsed.error.issues[0]?.message ?? "Check the template and try again.");
      return;
    }

    const requestId = ++previewRequest.current;
    setPreviewPending(true);
    setPreviewError(null);
    // Give typing a short pause so one edit does not start one MJML build per key.
    const timer = window.setTimeout(async () => {
      try {
        const result = await previewEmailTemplateAction(draft);
        if (requestId !== previewRequest.current) return;
        if (!result.ok) {
          setPreviewError(result.error);
          return;
        }
        setPreview({
          subject: result.subject,
          html: result.html,
          unknownTags: result.unknownTags,
        });
      } catch {
        if (requestId === previewRequest.current) {
          setPreviewError("The email preview could not be built. Check the template and try again.");
        }
      } finally {
        if (requestId === previewRequest.current) setPreviewPending(false);
      }
    }, 300);

    return () => {
      window.clearTimeout(timer);
      previewRequest.current += 1;
    };
  }, [draft]);

  function change(patch: Partial<EmailTemplateDraft>) {
    setDraft((current) => ({ ...current, ...patch }));
    setFields({});
    setError(null);
  }

  function selectTemplate(template: EmailTemplateRecord) {
    setSelectedId(template.id);
    setDraft(draftFromTemplate(template));
    setPreview(null);
    setPreviewError(null);
    setPendingSample(null);
    setError(null);
    setFields({});
    setNotice(null);
  }

  function startNew() {
    setSelectedId(null);
    setDraft(newEmailTemplateDraft(defaultAccentColor));
    setPreview(null);
    setPreviewError(null);
    setPendingSample(null);
    setError(null);
    setFields({});
    setNotice("New template. Choose a sample or write your own.");
  }

  function applySample(sample: SampleEmailTemplate) {
    setDraft({
      name: sample.name,
      kind: sample.kind,
      subject: sample.subject,
      blocks: sample.blocks.map((block) => ({ ...block })),
      accentColor: draft.accentColor,
      font: draft.font,
    });
    setPreview(null);
    setPreviewError(null);
    setError(null);
    setFields({});
    setNotice("Sample applied. Press Save template to keep it.");
  }

  function requestSample(sample: SampleEmailTemplate) {
    if (selectedId) {
      setPendingSample(sample);
      return;
    }
    applySample(sample);
  }

  function updateBlock(index: number, next: EmailBlock) {
    setDraft((current) => ({
      ...current,
      blocks: current.blocks.map((block, at) => (at === index ? next : block)),
    }));
    setFields({});
    setError(null);
  }

  function updateBlockField(index: number, field: string, value: string) {
    setDraft((current) => ({
      ...current,
      blocks: current.blocks.map((block, at) => {
        if (at !== index) return block;
        if (block.type === "heading" || block.type === "text" || block.type === "footer") {
          return { ...block, text: value };
        }
        if (block.type === "button" && (field === "label" || field === "url")) {
          return { ...block, [field]: value };
        }
        return block;
      }),
    }));
    setFields({});
    setError(null);
  }

  function moveBlock(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= draft.blocks.length) return;
    setDraft((current) => {
      const blocks = [...current.blocks];
      const [moved] = blocks.splice(index, 1);
      if (!moved) return current;
      blocks.splice(target, 0, moved);
      return { ...current, blocks };
    });
  }

  function removeBlock(index: number) {
    setDraft((current) => ({
      ...current,
      blocks: current.blocks.filter((_, at) => at !== index),
    }));
  }

  function addBlock(type: EmailBlockType) {
    setDraft((current) => ({ ...current, blocks: [...current.blocks, newBlock(type)] }));
  }

  function insertTag(tag: string) {
    if (lastField === "subject") {
      change({ subject: `${draft.subject}${tag}` });
      return;
    }
    if (lastField?.startsWith("blocks.")) {
      const [, index, field] = lastField.split(".");
      const at = Number(index);
      if (Number.isInteger(at) && field) {
        const block = draft.blocks[at];
        if (block) {
          const current =
            block.type === "button" && field === "url"
              ? block.url
              : block.type === "button" && field === "label"
                ? block.label
                : block.type === "heading" || block.type === "text" || block.type === "footer"
                  ? block.text
                  : "";
          updateBlockField(at, field, `${current}${tag}`);
          return;
        }
      }
    }
    const firstText = draft.blocks.findIndex((block) => block.type === "text");
    if (firstText >= 0) {
      const block = draft.blocks[firstText];
      if (block?.type === "text") updateBlockField(firstText, "text", `${block.text}${tag}`);
      return;
    }
    change({ subject: `${draft.subject}${tag}` });
  }

  async function save() {
    if (!canWrite || savePending) return;
    setSavePending(true);
    setError(null);
    setFields({});
    try {
      const result = await saveEmailTemplateAction({
        ...draft,
        ...(selectedId ? { id: selectedId } : {}),
      });
      if (!result.ok) {
        setError(result.error);
        setFields(result.fields ?? {});
        toast.error("Not saved", result.error);
        return;
      }
      setSelectedId(result.template.id);
      setDraft(draftFromTemplate(result.template));
      setNotice("Template saved.");
      toast.success("Template saved", "Your email template is saved.");
      router.refresh();
    } finally {
      setSavePending(false);
    }
  }

  async function sendTest() {
    if (!canWrite || testPending) return;
    setTestPending(true);
    setError(null);
    const loadingId = toast.show({
      type: "loading",
      title: "Sending the test email...",
      duration: null,
    });
    try {
      const result = await sendEmailTemplateTestAction(draft);
      if (loadingId) toast.dismiss(loadingId);
      if (!result.ok) {
        setError(result.error);
        toast.error("Test not sent", result.error);
        return;
      }
      setNotice(`Test email sent to ${result.to}.`);
      toast.success("Test email sent", `Sent to ${result.to}.`);
    } finally {
      if (loadingId) toast.dismiss(loadingId);
      setTestPending(false);
    }
  }

  async function removeTemplate() {
    if (!selectedId) return;
    const result = await deleteEmailTemplateAction(selectedId);
    if (!result.ok) {
      setError(result.error ?? "The email template was not deleted. Try again.");
      toast.error("Not deleted", result.error ?? "The email template was not deleted.");
      return;
    }
    toast.success("Template deleted", "The email template was deleted.");
    setSelectedId(null);
    setDraft(newEmailTemplateDraft(defaultAccentColor));
    setPreview(null);
    setPreviewError(null);
    setNotice("Template deleted.");
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {!canWrite ? (
        <p className="text-sm text-muted">
          Only the business owner can change email templates. You can read and preview them.
        </p>
      ) : null}
      {!sendingDomainVerified ? (
        <p className="text-xs text-muted">{sendingDomainFallbackLine(businessDomain)}</p>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] xl:grid-cols-[minmax(0,0.7fr)_minmax(0,1fr)_minmax(0,1.15fr)]">
        <div className="min-w-0 space-y-4">
          <Card>
            <CardHeader
              title="Your templates"
              description="One place for the emails this business sends."
              action={
                <Button size="sm" icon={<Plus className="size-4" aria-hidden />} onClick={startNew}>
                  New template
                </Button>
              }
            />
            <CardBody className="border-t border-hairline p-0">
              {templates.length === 0 ? (
                <div className="p-4">
                  <EmptyState
                    icon={Mail}
                    title="No email templates yet"
                    description="Start from a sample, then change the words and colors."
                    compact
                  />
                </div>
              ) : (
                <ul className="divide-y divide-hairline">
                  {templates.map((template) => (
                    <li key={template.id}>
                      <button
                        type="button"
                        onClick={() => selectTemplate(template)}
                        aria-current={selectedId === template.id ? "true" : undefined}
                        className={`flex min-h-11 w-full flex-col items-start gap-0.5 px-4 py-3 text-left hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent ${
                          selectedId === template.id ? "bg-raised" : ""
                        }`}
                      >
                        <span className="text-sm font-semibold text-ink">{template.name}</span>
                        <span className="text-xs text-muted">
                          {EMAIL_TEMPLATE_KIND_LABELS[template.kind]} · {formatRelative(template.updatedAt)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Start from a sample"
              description="One press fills the editor. Change anything before you save."
            />
            <CardBody className="space-y-2 border-t border-hairline">
              {SAMPLE_TEMPLATES.map((sample) => (
                <div
                  key={sample.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-hairline px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-ink">{sample.name}</p>
                    <p className="text-xs text-muted">{EMAIL_TEMPLATE_KIND_LABELS[sample.kind]}</p>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => requestSample(sample)}>
                    Use this template
                  </Button>
                </div>
              ))}
            </CardBody>
          </Card>
        </div>

        <div className="space-y-4 xl:contents">
          <Card>
            <CardHeader
              title={selectedId ? "Edit template" : "New template"}
              description="The subject and the body can hold tags. The tag list below says what each one fills in."
            />
            <CardBody className="space-y-4 border-t border-hairline">
              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  label="Template name"
                  value={draft.name}
                  maxLength={80}
                  error={fields.name}
                  onChange={(event) => change({ name: event.target.value })}
                />
                <Select
                  label="Kind"
                  value={draft.kind}
                  options={KIND_OPTIONS}
                  onChange={(value) => change({ kind: value as EmailTemplateDraft["kind"] })}
                />
              </div>

              <Input
                label="Subject"
                value={draft.subject}
                maxLength={200}
                error={fields.subject}
                hint="One line. Tags work here too."
                onFocus={() => setLastField("subject")}
                onChange={(event) => change({ subject: event.target.value })}
              />

              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  label="Accent color"
                  value={draft.accentColor}
                  maxLength={7}
                  error={fields.accentColor}
                  hint="Use a hex color, such as #60a5fa."
                  onChange={(event) => change({ accentColor: event.target.value })}
                />
                <Select
                  label="Font"
                  value={draft.font}
                  options={FONT_OPTIONS}
                  onChange={(value) => change({ font: value as EmailTemplateDraft["font"] })}
                />
              </div>

              <div className="rounded-control border border-hairline p-3">
                <p className="text-xs text-muted">
                  Your logo comes from your business profile. If it is empty, your business name shows
                  in its place.
                </p>
                <p className="mt-1 text-xs text-muted">
                  {business.logoUrl ? "Your saved logo will show in the logo block." : "No logo is saved yet."}
                </p>
              </div>

              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-ink">Blocks</h3>
                  <div className="flex flex-wrap gap-1.5">
                    {(["heading", "text", "button", "logo", "divider", "footer"] as const).map((type) => (
                      <Button
                        key={type}
                        size="sm"
                        variant="secondary"
                        icon={<Plus className="size-3.5" aria-hidden />}
                        onClick={() => addBlock(type)}
                      >
                        {BLOCK_LABELS[type]}
                      </Button>
                    ))}
                  </div>
                </div>

                {draft.blocks.map((block, index) => (
                  <div key={`${block.type}-${index}`} className="rounded-control border border-hairline p-3">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-ink">
                        {index + 1}. {BLOCK_LABELS[block.type]}
                      </p>
                      <div className="flex items-center gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          iconOnly
                          aria-label={`Move ${BLOCK_LABELS[block.type]} up`}
                          icon={<ArrowUp className="size-4" aria-hidden />}
                          disabled={index === 0}
                          onClick={() => moveBlock(index, -1)}
                        />
                        <Button
                          size="sm"
                          variant="ghost"
                          iconOnly
                          aria-label={`Move ${BLOCK_LABELS[block.type]} down`}
                          icon={<ArrowDown className="size-4" aria-hidden />}
                          disabled={index === draft.blocks.length - 1}
                          onClick={() => moveBlock(index, 1)}
                        />
                        <Button
                          size="sm"
                          variant="ghost"
                          iconOnly
                          aria-label={`Remove ${BLOCK_LABELS[block.type]}`}
                          icon={<Trash2 className="size-4" aria-hidden />}
                          onClick={() => removeBlock(index)}
                        />
                      </div>
                    </div>

                    {block.type === "heading" ? (
                      <Input
                        label="Heading"
                        value={block.text}
                        maxLength={160}
                        onFocus={() => setLastField(`blocks.${index}.text`)}
                        onChange={(event) => updateBlockField(index, "text", event.target.value)}
                      />
                    ) : null}
                    {block.type === "text" ? (
                      <Textarea
                        label="Text"
                        value={block.text}
                        maxLength={4000}
                        rows={4}
                        onFocus={() => setLastField(`blocks.${index}.text`)}
                        onChange={(event) => updateBlockField(index, "text", event.target.value)}
                      />
                    ) : null}
                    {block.type === "button" ? (
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Input
                          label="Button label"
                          value={block.label}
                          maxLength={80}
                          onFocus={() => setLastField(`blocks.${index}.label`)}
                          onChange={(event) => updateBlockField(index, "label", event.target.value)}
                        />
                        <Input
                          label="Button link"
                          value={block.url}
                          maxLength={500}
                          hint="Use a full link, or a tag such as {{business.booking_link}}."
                          onFocus={() => setLastField(`blocks.${index}.url`)}
                          onChange={(event) => updateBlockField(index, "url", event.target.value)}
                        />
                      </div>
                    ) : null}
                    {block.type === "footer" ? (
                      <Textarea
                        label="Footer"
                        value={block.text}
                        maxLength={500}
                        rows={2}
                        onFocus={() => setLastField(`blocks.${index}.text`)}
                        onChange={(event) => updateBlockField(index, "text", event.target.value)}
                      />
                    ) : null}
                    {block.type === "logo" ? (
                      <p className="text-xs text-muted">The saved business logo shows here.</p>
                    ) : null}
                    {block.type === "divider" ? (
                      <p className="text-xs text-muted">A thin line separates the parts of the email.</p>
                    ) : null}
                  </div>
                ))}
              </div>

              <div className="space-y-2 rounded-control border border-hairline p-3">
                <h3 className="text-sm font-semibold text-ink">Tags</h3>
                <p className="text-xs text-muted">
                  Put the cursor in the subject or a block, then press Insert. The preview uses{" "}
                  {SAMPLE_CUSTOMER.name} and your saved business facts.
                </p>
                <ul className="divide-y divide-hairline">
                  {MERGE_TAGS.map((tag) => (
                    <li key={tag.tag} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <div className="min-w-0">
                        <code className="text-xs text-ink">{tag.tag}</code>
                        <p className="text-xs text-muted">{tag.description}</p>
                      </div>
                      <Button size="sm" variant="ghost" onClick={() => insertTag(tag.tag)}>
                        Insert
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>

              {error ? (
                <p role="alert" className="text-xs text-danger">
                  {error}
                </p>
              ) : null}
              {notice ? <p className="text-xs text-ok">{notice}</p> : null}

              <div className="flex flex-wrap justify-end gap-2">
                {selectedId && canWrite ? (
                  <Button
                    variant="ghost"
                    icon={<Trash2 className="size-4" aria-hidden />}
                    onClick={() => setDeleteOpen(true)}
                  >
                    Delete template
                  </Button>
                ) : null}
                <Button
                  variant="secondary"
                  icon={<Send className="size-4" aria-hidden />}
                  onClick={sendTest}
                  disabled={!canWrite || testPending}
                >
                  {testPending ? "Sending" : "Send test email"}
                </Button>
                <Button
                  variant="primary"
                  icon={<Save className="size-4" aria-hidden />}
                  onClick={save}
                  disabled={!canWrite || savePending}
                >
                  {savePending ? "Saving" : "Save template"}
                </Button>
              </div>
              <p className="text-xs text-muted">
                A test email goes only to you, not to a customer. It goes to {senderEmail} from
                PR-AXIS with your business name.
              </p>
            </CardBody>
          </Card>

          <Card className="xl:sticky xl:top-4 xl:self-start">
            <CardHeader
              title="Preview"
              description={`Filled with ${SAMPLE_CUSTOMER.name} and your saved business facts. Updates as you type.`}
              action={
                previewPending ? <span className="text-xs text-muted">Updating...</span> : undefined
              }
            />
            <CardBody className="space-y-2 border-t border-hairline">
              {previewError ? (
                <p role="alert" className="text-xs text-danger">
                  {previewError}
                </p>
              ) : null}
              {preview ? (
                <>
                  {preview.unknownTags.length > 0 ? (
                    <p
                      role="status"
                      className="rounded-control border border-warn/30 bg-warn/10 px-3 py-2 text-xs text-warn"
                    >
                      Unknown tags stay as typed: {preview.unknownTags.join(", ")}.
                    </p>
                  ) : null}
                  <p className="text-xs text-muted">
                    Subject: {preview.subject || "No subject yet"}
                  </p>
                  <div className="overflow-x-auto rounded-control border border-hairline bg-white">
                    <iframe
                      title="Email preview"
                      sandbox=""
                      srcDoc={preview.html}
                      className="block h-[32rem] w-[600px] max-w-none"
                    />
                  </div>
                </>
              ) : (
                <p className="text-sm text-muted">
                  {previewPending
                    ? `Building the preview with ${SAMPLE_CUSTOMER.name} and your saved business facts.`
                    : "Start typing to see the preview."}
                </p>
              )}
            </CardBody>
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={pendingSample !== null}
        title="Use this template?"
        description="This replaces the template in the editor. Your saved template stays as it is until you press Save template. Any unsaved changes in the editor are replaced."
        confirmLabel="Use this template"
        destructive={false}
        onConfirm={() => {
          if (pendingSample) applySample(pendingSample);
        }}
        onClose={() => setPendingSample(null)}
      />

      <ConfirmDialog
        open={deleteOpen}
        title="Delete this template?"
        description="The template is removed from this business. The emails already sent are not changed."
        confirmLabel="Delete template"
        onConfirm={removeTemplate}
        onClose={() => setDeleteOpen(false)}
      />
    </div>
  );
}
