"use client";

import { Fragment, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useRouter } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import {
  AlignLeft,
  ArrowDown,
  ArrowUp,
  Copy,
  GripVertical,
  Heading as HeadingIcon,
  Image as ImageIcon,
  ImagePlus,
  Link2,
  MoveVertical,
  Minus,
  Save,
  Send,
  Trash2,
  Type,
} from "lucide-react";
import {
  deleteEmailTemplateAction,
  duplicateEmailTemplateAction,
  previewEmailTemplateAction,
  saveEmailTemplateAction,
  sendEmailTemplateTestAction,
  uploadEmailImageAction,
} from "@/app/(client)/settings/emails/actions";
import { StarterDesigns } from "@/components/client/email-templates/StarterDesigns";
import { TemplateList } from "@/components/client/email-templates/TemplateList";
import { TemplatePreview } from "@/components/client/email-templates/TemplatePreview";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Input, Select, Textarea } from "@/components/ui/Input";
import {
  EMAIL_BLOCK_TYPES,
  EMAIL_FONTS,
  EMAIL_IMAGE_WIDTHS,
  EMAIL_SPACER_SIZES,
  EMAIL_SUBJECT_HINT,
  EMAIL_SUBJECT_LONG_NOTE,
  EMAIL_SUBJECT_MAX_LENGTH,
  EMAIL_TEMPLATE_KINDS,
  EMAIL_TEMPLATE_KIND_LABELS,
  MERGE_TAGS,
  SAMPLE_TEMPLATES,
  draftFromTemplate,
  emailSubjectCountLabel,
  emailSubjectIsLong,
  emailTemplateBodyIsEmpty,
  emailTemplatePreviewSchema,
  insertMergeTag,
  newEmailTemplateDraft,
  sendingDomainFallbackLine,
  type EmailBlock,
  type EmailBlockType,
  type EmailBusinessFacts,
  type EmailTemplateDraft,
  type EmailTemplatePreviewData,
  type EmailTemplateRecord,
  type EmailSpacerSize,
  type SampleEmailTemplate,
} from "@/lib/email-templates";
import { EMAIL_IMAGE_ACCEPT, EMAIL_IMAGE_COPY } from "@/lib/email-images";
import {
  EMAIL_STARTER_DESIGNS,
  EMAIL_STARTER_DESIGNS_COPY,
  applyEmailStarterDesign,
  starterDesignNeedsConfirm,
  type EmailStarterDesign,
} from "@/lib/email-starter-designs";
import {
  EMAIL_BLOCK_LABELS,
  clampInsertIndex,
  editableBlockField,
  indexAfterEmailBlockMove,
  insertEmailBlock,
  moveEmailBlock,
  moveEmailBlockBy,
  removeEmailBlock,
} from "@/lib/email-builder";
import { cn } from "@/lib/utils/cn";

const KIND_OPTIONS = EMAIL_TEMPLATE_KINDS.map((kind) => ({
  value: kind,
  label: EMAIL_TEMPLATE_KIND_LABELS[kind],
}));

const FONT_OPTIONS = EMAIL_FONTS.map((font) => ({ value: font.id, label: font.label }));

const BLOCK_ICONS: Record<EmailBlockType, LucideIcon> = {
  heading: HeadingIcon,
  text: Type,
  button: Link2,
  logo: ImageIcon,
  image: ImagePlus,
  spacer: MoveVertical,
  divider: Minus,
  footer: AlignLeft,
};

const SPACER_PREVIEW_CLASS: Record<EmailSpacerSize, string> = {
  small: "h-2",
  medium: "h-4",
  large: "h-8",
};

type DragSource =
  | { kind: "new"; blockType: EmailBlockType }
  | { kind: "existing"; index: number };

type DragSession = {
  pointerId: number;
  startX: number;
  startY: number;
  active: boolean;
  source: DragSource;
};

function blockSummary(block: EmailBlock, business: EmailBusinessFacts): string {
  if (block.type === "heading" || block.type === "text" || block.type === "footer") {
    return block.text.trim() || "No words yet.";
  }
  if (block.type === "button") {
    const parts = [block.label.trim(), block.url.trim()].filter(Boolean);
    return parts.join(" · ") || "No button words yet.";
  }
  if (block.type === "logo") {
    return business.logoUrl ? "Your saved logo." : "Your business name.";
  }
  if (block.type === "image") {
    const alt = block.alt.trim() || "No alt text yet.";
    const width =
      EMAIL_IMAGE_WIDTHS.find((option) => option.id === block.width)?.label ?? "Full width";
    return `${alt} · ${width}`;
  }
  if (block.type === "spacer") {
    const size =
      EMAIL_SPACER_SIZES.find((option) => option.id === block.size)?.label ?? "Medium";
    return `${size} space.`;
  }
  return "A thin line.";
}

function DropLine() {
  return (
    <div
      aria-hidden
      data-email-drop-line
      className="h-1 rounded-full bg-accent"
    />
  );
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
  const initialTemplate = templates[0] ?? null;
  const [selectedId, setSelectedId] = useState<string | null>(initialTemplate?.id ?? null);
  const [draft, setDraft] = useState<EmailTemplateDraft>(() =>
    initialTemplate ? draftFromTemplate(initialTemplate) : newEmailTemplateDraft(defaultAccentColor),
  );
  const [selectedBlock, setSelectedBlock] = useState<number | null>(0);
  const [preview, setPreview] = useState<EmailTemplatePreviewData | null>(null);
  const [previewPending, setPreviewPending] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [savePending, setSavePending] = useState(false);
  const [testPending, setTestPending] = useState(false);
  const [duplicatePending, setDuplicatePending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [uploadingBlock, setUploadingBlock] = useState<number | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [pendingSample, setPendingSample] = useState<SampleEmailTemplate | null>(null);
  const [pendingDesign, setPendingDesign] = useState<EmailStarterDesign | null>(null);
  const [pendingCaret, setPendingCaret] = useState<{ field: string; position: number } | null>(null);
  const [drag, setDrag] = useState<{ source: DragSource; targetIndex: number | null } | null>(null);
  const previewRequest = useRef(0);
  const fieldElements = useRef(new Map<string, HTMLInputElement | HTMLTextAreaElement>());
  const lastCaret = useRef<{ field: string; start: number; end: number } | null>(null);
  const stackRef = useRef<HTMLDivElement | null>(null);
  const dragSession = useRef<DragSession | null>(null);
  const suppressClick = useRef(false);

  useEffect(() => {
    const source = draft;
    if (emailTemplateBodyIsEmpty(source)) {
      setPreview(null);
      setPreviewError(null);
      setPreviewPending(false);
      return;
    }
    const parsed = emailTemplatePreviewSchema.safeParse(source);
    if (!parsed.success) {
      setPreviewPending(false);
      setPreviewError(parsed.error.issues[0]?.message ?? "Check the template and try again.");
      return;
    }

    const requestId = ++previewRequest.current;
    setPreviewPending(true);
    setPreviewError(null);
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const result = await previewEmailTemplateAction(source);
          if (requestId !== previewRequest.current) return;
          if (!result.ok) {
            setPreviewError(result.error);
            return;
          }
          setPreview({
            subject: result.subject,
            html: result.html,
            text: result.text,
            unknownTags: result.unknownTags,
            missingFields: result.missingFields,
          });
        } catch {
          if (requestId === previewRequest.current) {
            setPreviewError("The email preview could not be built. Check the template and try again.");
          }
        } finally {
          if (requestId === previewRequest.current) setPreviewPending(false);
        }
      })();
    }, 200);

    return () => {
      window.clearTimeout(timer);
      previewRequest.current += 1;
    };
  }, [draft]);

  useEffect(() => {
    if (!pendingCaret) return;
    const element = fieldElements.current.get(pendingCaret.field);
    if (element && document.contains(element)) {
      element.focus();
      element.setSelectionRange(pendingCaret.position, pendingCaret.position);
    }
    setPendingCaret(null);
  }, [pendingCaret]);

  function change(patch: Partial<EmailTemplateDraft>) {
    setDraft((current) => ({ ...current, ...patch }));
    setFields({});
    setError(null);
  }

  function selectTemplate(template: EmailTemplateRecord) {
    setSelectedId(template.id);
    setDraft(draftFromTemplate(template));
    setSelectedBlock(0);
    setPreview(null);
    setPreviewError(null);
    setPendingSample(null);
    setPendingDesign(null);
    setError(null);
    setFields({});
    setNotice(null);
  }

  function startNew() {
    setSelectedId(null);
    setDraft(newEmailTemplateDraft(defaultAccentColor));
    setSelectedBlock(0);
    setPreview(null);
    setPreviewError(null);
    setPendingSample(null);
    setPendingDesign(null);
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
    setSelectedBlock(0);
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

  function applyDesign(design: EmailStarterDesign) {
    setDraft((current) => applyEmailStarterDesign(current, design));
    setSelectedBlock(0);
    setError(null);
    setFields({});
    setNotice(EMAIL_STARTER_DESIGNS_COPY.notice(design.name));
  }

  function requestDesign(design: EmailStarterDesign) {
    if (starterDesignNeedsConfirm(draft.blocks)) {
      setPendingDesign(design);
      return;
    }
    applyDesign(design);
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
        if (block.type === "image") {
          if (field === "alt") return { ...block, alt: value };
          if (field === "link") return { ...block, link: value };
          if (field === "url") return { ...block, url: value };
          if (field === "width" && (value === "full" || value === "half")) {
            return { ...block, width: value };
          }
        }
        if (
          block.type === "spacer" &&
          field === "size" &&
          (value === "small" || value === "medium" || value === "large")
        ) {
          return { ...block, size: value };
        }
        return block;
      }),
    }));
    setFields({});
    setError(null);
  }

  function moveBlockBy(index: number, direction: -1 | 1) {
    const result = moveEmailBlockBy(draft.blocks, index, direction);
    if (result.blocks === draft.blocks) return;
    setDraft((current) => ({ ...current, blocks: result.blocks }));
    if (selectedBlock === index) setSelectedBlock(result.index);
    else if (selectedBlock === result.index) setSelectedBlock(index);
    setFields({});
    setError(null);
  }

  function removeBlock(index: number) {
    const blocks = removeEmailBlock(draft.blocks, index);
    if (blocks === draft.blocks) return;
    setDraft((current) => ({ ...current, blocks }));
    if (selectedBlock !== null) {
      if (selectedBlock === index) {
        setSelectedBlock(blocks.length > 0 ? Math.min(index, blocks.length - 1) : null);
      } else if (selectedBlock > index) {
        setSelectedBlock(selectedBlock - 1);
      }
    }
    setFields({});
    setError(null);
  }

  function insertBlock(type: EmailBlockType, atIndex: number) {
    const at = clampInsertIndex(atIndex, draft.blocks.length);
    const blocks = insertEmailBlock(draft.blocks, type, at);
    setDraft((current) => ({ ...current, blocks }));
    setSelectedBlock(at);
    setFields({});
    setError(null);
  }

  function addBlock(type: EmailBlockType) {
    insertBlock(type, draft.blocks.length);
  }

  async function chooseImage(index: number, file: File | null) {
    if (!file || uploadingBlock !== null || !canWrite) return;
    setUploadingBlock(index);
    setError(null);
    setFields({});
    const loadingId = toast.show({
      type: "loading",
      title: EMAIL_IMAGE_COPY.uploading,
      duration: null,
    });
    try {
      const form = new FormData();
      form.set("image", file);
      const result = await uploadEmailImageAction(form);
      if (loadingId) toast.dismiss(loadingId);
      if (!result.ok) {
        setError(result.error);
        toast.error(EMAIL_IMAGE_COPY.uploadFailed, result.error);
        return;
      }
      updateBlockField(index, "url", result.url);
      setFailedImages((current) => {
        if (!current[result.url]) return current;
        const next = { ...current };
        delete next[result.url];
        return next;
      });
      toast.success(EMAIL_IMAGE_COPY.uploaded, EMAIL_IMAGE_COPY.uploadedDetail);
    } catch {
      const message = EMAIL_IMAGE_COPY.failed;
      if (loadingId) toast.dismiss(loadingId);
      setError(message);
      toast.error(EMAIL_IMAGE_COPY.uploadFailed, message);
    } finally {
      if (loadingId) toast.dismiss(loadingId);
      setUploadingBlock(null);
    }
  }

  function applyDrop(source: DragSource, gapIndex: number) {
    if (source.kind === "new") {
      insertBlock(source.blockType, gapIndex);
      return;
    }
    const result = moveEmailBlock(draft.blocks, source.index, gapIndex);
    if (result.blocks === draft.blocks) return;
    setDraft((current) => ({ ...current, blocks: result.blocks }));
    if (selectedBlock !== null) {
      setSelectedBlock(indexAfterEmailBlockMove(selectedBlock, source.index, result.index));
    }
    setFields({});
    setError(null);
  }

  function gapAtPoint(clientX: number, clientY: number): number | null {
    const stack = stackRef.current;
    if (!stack) return null;
    const rect = stack.getBoundingClientRect();
    if (
      clientX < rect.left - 48 ||
      clientX > rect.right + 48 ||
      clientY < rect.top - 32 ||
      clientY > rect.bottom + 32
    ) {
      return null;
    }
    const cards = Array.from(stack.querySelectorAll<HTMLElement>("[data-email-block-card]"));
    if (cards.length === 0) return 0;
    for (let index = 0; index < cards.length; index += 1) {
      const card = cards[index];
      if (!card) continue;
      const cardRect = card.getBoundingClientRect();
      if (clientY < cardRect.top + cardRect.height / 2) return index;
    }
    return cards.length;
  }

  function beginPointerDrag(
    event: ReactPointerEvent<HTMLButtonElement>,
    source: DragSource,
  ) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    suppressClick.current = false;
    dragSession.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      active: false,
      source,
    };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // The handle still receives the drag through its parent.
    }
  }

  function onDragMove(event: ReactPointerEvent<HTMLButtonElement>) {
    const session = dragSession.current;
    if (!session || session.pointerId !== event.pointerId) return;
    if (!session.active) {
      const distance = Math.hypot(event.clientX - session.startX, event.clientY - session.startY);
      if (distance < 6) return;
      session.active = true;
    }
    event.preventDefault();
    setDrag({ source: session.source, targetIndex: gapAtPoint(event.clientX, event.clientY) });
  }

  function onDragEnd(event: ReactPointerEvent<HTMLButtonElement>) {
    const session = dragSession.current;
    if (!session || session.pointerId !== event.pointerId) return;
    dragSession.current = null;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // The browser already released capture.
    }
    if (!session.active) return;
    suppressClick.current = true;
    const targetIndex = gapAtPoint(event.clientX, event.clientY);
    setDrag(null);
    event.preventDefault();
    if (targetIndex !== null) applyDrop(session.source, targetIndex);
  }

  function onDragCancel(event: ReactPointerEvent<HTMLButtonElement>) {
    const session = dragSession.current;
    if (!session || session.pointerId !== event.pointerId) return;
    dragSession.current = null;
    setDrag(null);
  }

  function onPaletteClick(type: EmailBlockType) {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    addBlock(type);
  }

  function trackCaret(field: string, element: HTMLElement) {
    if (!(element instanceof HTMLInputElement) && !(element instanceof HTMLTextAreaElement)) return;
    fieldElements.current.set(field, element);
    const length = element.value.length;
    const start = Math.max(0, Math.min(element.selectionStart ?? length, length));
    const end = Math.max(start, Math.min(element.selectionEnd ?? start, length));
    lastCaret.current = { field, start, end };
  }

  function fieldValue(field: string): string | null {
    if (field === "subject") return draft.subject;
    if (!field.startsWith("blocks.")) return null;
    const [, index, key] = field.split(".");
    const at = Number(index);
    const block = draft.blocks[at];
    if (!Number.isInteger(at) || !key || !block) return null;
    if (block.type === "heading" || block.type === "text" || block.type === "footer") {
      return key === "text" ? block.text : null;
    }
    if (block.type === "button") {
      if (key === "label") return block.label;
      if (key === "url") return block.url;
    }
    if (block.type === "image") {
      if (key === "alt") return block.alt;
      if (key === "link") return block.link;
    }
    return null;
  }

  function defaultInsertField(): string {
    const selected = selectedBlock !== null ? draft.blocks[selectedBlock] : null;
    const selectedField =
      selected && selectedBlock !== null ? editableBlockField(selected, selectedBlock) : null;
    if (selectedField) return selectedField;
    const first = draft.blocks.findIndex(
      (block) =>
        block.type !== "logo" && block.type !== "divider" && block.type !== "spacer",
    );
    if (first >= 0) {
      const block = draft.blocks[first];
      if (block) {
        const field = editableBlockField(block, first);
        if (field) return field;
      }
    }
    return "subject";
  }

  function insertTag(tag: string) {
    const remembered = lastCaret.current;
    const rememberedValue = remembered ? fieldValue(remembered.field) : null;
    const field = remembered && rememberedValue !== null ? remembered.field : defaultInsertField();
    const current = fieldValue(field);
    if (current === null) return;
    const start =
      remembered?.field === field ? Math.min(remembered.start, current.length) : current.length;
    const end =
      remembered?.field === field
        ? Math.max(start, Math.min(remembered.end, current.length))
        : current.length;
    const inserted = insertMergeTag(current, start, end, tag);
    if (field === "subject") {
      change({ subject: inserted.value });
    } else {
      const [, index, key] = field.split(".");
      const at = Number(index);
      if (key) updateBlockField(at, key, inserted.value);
    }
    lastCaret.current = { field, start: inserted.caret, end: inserted.caret };
    setPendingCaret({ field, position: inserted.caret });
  }

  async function save() {
    if (!canWrite || savePending) return;
    setSavePending(true);
    setError(null);
    setFields({});
    const loadingId = toast.show({
      type: "loading",
      title: "Saving the email template...",
      duration: null,
    });
    try {
      const result = await saveEmailTemplateAction({
        ...draft,
        ...(selectedId ? { id: selectedId } : {}),
      });
      if (loadingId) toast.dismiss(loadingId);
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
    } catch {
      const message = "The email template was not saved. Check the fields, then try again.";
      setError(message);
      toast.error("Not saved", message);
    } finally {
      if (loadingId) toast.dismiss(loadingId);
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

  async function duplicateTemplate() {
    if (!selectedId || !canWrite || duplicatePending) return;
    setDuplicatePending(true);
    setError(null);
    setNotice(null);
    const loadingId = toast.show({
      type: "loading",
      title: "Copying the template...",
      duration: null,
    });
    try {
      const result = await duplicateEmailTemplateAction(selectedId);
      if (loadingId) toast.dismiss(loadingId);
      if (!result.ok) {
        setError(result.error);
        toast.error("Not copied", result.error);
        return;
      }
      setSelectedId(result.template.id);
      setDraft(draftFromTemplate(result.template));
      setSelectedBlock(0);
      setPreview(null);
      setPreviewError(null);
      setNotice(`Copied as ${result.template.name}.`);
      toast.success("Template copied", `Copied as ${result.template.name}.`);
      router.refresh();
    } catch {
      const message = "The email template was not copied. Try again.";
      setError(message);
      toast.error("Not copied", message);
    } finally {
      if (loadingId) toast.dismiss(loadingId);
      setDuplicatePending(false);
    }
  }

  async function removeTemplate() {
    if (!selectedId) return;
    const loadingId = toast.show({
      type: "loading",
      title: "Deleting the email template...",
      duration: null,
    });
    try {
      const result = await deleteEmailTemplateAction(selectedId);
      if (loadingId) toast.dismiss(loadingId);
      if (!result.ok) {
        setError(result.error ?? "The email template was not deleted. Try again.");
        toast.error("Not deleted", result.error ?? "The email template was not deleted. Try again.");
        return;
      }
      toast.success("Template deleted", "The email template was deleted.");
      setSelectedId(null);
      setDraft(newEmailTemplateDraft(defaultAccentColor));
      setSelectedBlock(0);
      setPreview(null);
      setPreviewError(null);
      setNotice("Template deleted.");
      router.refresh();
    } catch {
      const message = "The email template was not deleted. Try again.";
      setError(message);
      toast.error("Not deleted", message);
    } finally {
      if (loadingId) toast.dismiss(loadingId);
    }
  }

  const activeBlock =
    selectedBlock !== null ? (draft.blocks[selectedBlock] ?? null) : null;
  const dragging = drag !== null;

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

      <div className="grid gap-4 lg:grid-cols-2">
        <TemplateList
          templates={templates}
          selectedId={selectedId}
          onSelect={selectTemplate}
          onCreate={startNew}
        />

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

      <Card>
        <CardHeader
          title={selectedId ? "Edit template" : "New template"}
          description="Write the name and subject, then build the email with blocks. Changes show in the preview; press Save template to keep them."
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

          <div className="space-y-1">
            <Input
              label="Subject"
              value={draft.subject}
              maxLength={EMAIL_SUBJECT_MAX_LENGTH}
              error={fields.subject}
              hint={EMAIL_SUBJECT_HINT}
              onFocus={(event) => trackCaret("subject", event.currentTarget)}
              onSelect={(event) => trackCaret("subject", event.currentTarget)}
              onChange={(event) => change({ subject: event.target.value })}
            />
            <p
              className={`text-xs ${
                emailSubjectIsLong(draft.subject) ? "text-warn" : "text-muted"
              }`}
            >
              {emailSubjectCountLabel(draft.subject)}
              {emailSubjectIsLong(draft.subject) ? ` ${EMAIL_SUBJECT_LONG_NOTE}` : null}
            </p>
          </div>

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

          <StarterDesigns designs={EMAIL_STARTER_DESIGNS} onUse={requestDesign} />

          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(19rem,0.9fr)] xl:grid-cols-[9.5rem_minmax(0,1fr)_minmax(19.5rem,0.95fr)]">
            <div className="contents lg:col-start-1 lg:row-start-1 lg:grid lg:grid-cols-[8.5rem_minmax(0,1fr)] lg:gap-4 xl:contents">
              <Card className="xl:col-start-1 xl:row-start-1">
                <CardHeader
                  title="Blocks"
                  description="Drag a block into the email, or press to add it at the end."
                />
                <CardBody className="border-t border-hairline p-2">
                  <div className="flex flex-col gap-1">
                    {EMAIL_BLOCK_TYPES.map((type) => {
                      const Icon = BLOCK_ICONS[type];
                      const label = EMAIL_BLOCK_LABELS[type];
                      return (
                        <button
                          key={type}
                          type="button"
                          aria-label={`Add ${label} block`}
                          onClick={() => onPaletteClick(type)}
                          onPointerDown={(event) =>
                            beginPointerDrag(event, { kind: "new", blockType: type })
                          }
                          onPointerMove={onDragMove}
                          onPointerUp={onDragEnd}
                          onPointerCancel={onDragCancel}
                          onKeyDown={() => {
                            suppressClick.current = false;
                          }}
                          className="touch-target flex min-h-11 w-full cursor-grab touch-none items-center gap-2 rounded-control border border-hairline bg-surface px-2.5 py-2 text-left text-sm text-ink hover:bg-raised active:cursor-grabbing"
                        >
                          <Icon className="size-4 shrink-0 text-muted" aria-hidden />
                          <span className="min-w-0 truncate">{label}</span>
                        </button>
                      );
                    })}
                  </div>
                </CardBody>
              </Card>

              <Card className="min-w-0 xl:col-start-2 xl:row-start-1">
                <CardHeader
                  title="Email body"
                  description="Drag a block to reorder it. Click a block to edit its words."
                />
                <CardBody className="space-y-2 border-t border-hairline">
                  {dragging ? (
                    <p role="status" className="text-xs text-accent">
                      {drag.targetIndex === null
                        ? "Move over the email to choose a place."
                        : `Drop at position ${drag.targetIndex + 1}.`}
                    </p>
                  ) : null}
                  <div ref={stackRef} className="space-y-2">
                    {drag?.targetIndex === 0 ? <DropLine /> : null}
                    {draft.blocks.length === 0 ? (
                      <p className="rounded-control border border-dashed border-hairline p-4 text-center text-sm text-muted">
                        No blocks yet. Drag a block here to start.
                      </p>
                    ) : null}
                    {draft.blocks.map((block, index) => {
                      const label = EMAIL_BLOCK_LABELS[block.type];
                      const Icon = BLOCK_ICONS[block.type];
                      const isSelected = selectedBlock === index;
                      const isDragging =
                        drag?.source.kind === "existing" && drag.source.index === index;
                      return (
                        <Fragment key={`${block.type}-${index}`}>
                          <div
                            data-email-block-card
                            className={cn(
                              "rounded-control border p-2",
                              isSelected ? "border-accent bg-raised" : "border-hairline bg-surface",
                              isDragging ? "opacity-60" : "",
                            )}
                          >
                            <div className="flex flex-wrap items-center gap-1">
                              <button
                                type="button"
                                aria-label={`Drag ${label}`}
                                title={`Drag ${label}`}
                                onPointerDown={(event) =>
                                  beginPointerDrag(event, { kind: "existing", index })
                                }
                                onPointerMove={onDragMove}
                                onPointerUp={onDragEnd}
                                onPointerCancel={onDragCancel}
                                className="touch-target inline-flex size-11 shrink-0 cursor-grab touch-none items-center justify-center rounded-control text-muted hover:bg-raised hover:text-ink active:cursor-grabbing"
                              >
                                <GripVertical className="size-4" aria-hidden />
                              </button>
                              <button
                                type="button"
                                onClick={() => setSelectedBlock(index)}
                                aria-current={isSelected ? "true" : undefined}
                                className="touch-target flex min-h-11 min-w-32 flex-1 items-center gap-2 rounded-control px-1.5 py-1 text-left hover:bg-raised"
                              >
                                <Icon className="size-4 shrink-0 text-muted" aria-hidden />
                                <span className="min-w-0">
                                  <span className="block text-sm font-medium text-ink">{label}</span>
                                  <span className="block truncate text-xs text-muted">
                                    {blockSummary(block, business)}
                                  </span>
                                </span>
                              </button>
                              <div className="ml-auto flex shrink-0 items-center gap-0.5">
                                <button
                                  type="button"
                                  aria-label={`Move ${label} up`}
                                  disabled={index === 0}
                                  onClick={() => moveBlockBy(index, -1)}
                                  className="touch-target inline-flex size-11 items-center justify-center rounded-control text-muted hover:bg-raised hover:text-ink disabled:pointer-events-none disabled:opacity-40"
                                >
                                  <ArrowUp className="size-4" aria-hidden />
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Move ${label} down`}
                                  disabled={index === draft.blocks.length - 1}
                                  onClick={() => moveBlockBy(index, 1)}
                                  className="touch-target inline-flex size-11 items-center justify-center rounded-control text-muted hover:bg-raised hover:text-ink disabled:pointer-events-none disabled:opacity-40"
                                >
                                  <ArrowDown className="size-4" aria-hidden />
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Remove ${label}`}
                                  onClick={() => removeBlock(index)}
                                  className="touch-target inline-flex size-11 items-center justify-center rounded-control text-muted hover:bg-raised hover:text-danger"
                                >
                                  <Trash2 className="size-4" aria-hidden />
                                </button>
                              </div>
                            </div>
                            {block.type === "image" ? (
                              <div className="mt-2">
                                {block.url && !failedImages[block.url] ? (
                                  <div
                                    className={cn(
                                      "overflow-hidden rounded-control border border-hairline bg-surface",
                                      block.width === "half" ? "w-1/2" : "w-full",
                                    )}
                                  >
                                    <img
                                      src={block.url}
                                      alt={block.alt.trim() || "Image"}
                                      loading="lazy"
                                      className="block h-auto max-h-48 w-full object-contain"
                                      onError={() =>
                                        setFailedImages((current) => ({
                                          ...current,
                                          [block.url]: true,
                                        }))
                                      }
                                    />
                                  </div>
                                ) : (
                                  <div className="flex flex-col items-center justify-center gap-1 rounded-control border border-dashed border-hairline bg-surface px-3 py-3 text-center text-xs text-muted">
                                    <ImagePlus className="size-4" aria-hidden />
                                    <span className="font-medium text-ink">
                                      {block.url ? EMAIL_IMAGE_COPY.missing : EMAIL_IMAGE_COPY.noImage}
                                    </span>
                                    <span>
                                      {block.url
                                        ? EMAIL_IMAGE_COPY.missingDetail
                                        : EMAIL_IMAGE_COPY.noImageDetail}
                                    </span>
                                  </div>
                                )}
                              </div>
                            ) : null}
                            {block.type === "spacer" ? (
                              <div
                                aria-hidden
                                className={cn(
                                  "mt-2 rounded-control border border-dashed border-hairline bg-surface",
                                  SPACER_PREVIEW_CLASS[block.size],
                                )}
                              />
                            ) : null}
                          </div>
                          {drag?.targetIndex === index + 1 ? <DropLine /> : null}
                        </Fragment>
                      );
                    })}
                  </div>
                </CardBody>
              </Card>
            </div>

            <div className="contents lg:sticky lg:top-4 lg:col-start-2 lg:row-start-1 lg:flex lg:h-[calc(100vh-2rem)] lg:max-h-[56rem] lg:min-h-[32rem] lg:flex-col lg:gap-4 lg:self-start xl:col-start-3 xl:row-start-1">
              <Card className="min-w-0 shrink-0">
                <CardHeader
                  title="Edit block"
                  description={
                    activeBlock
                      ? `${EMAIL_BLOCK_LABELS[activeBlock.type]} block`
                      : "Click a block in the email body or the preview."
                  }
                />
                <CardBody className="space-y-3 border-t border-hairline">
                  {!activeBlock || selectedBlock === null ? (
                    <p className="text-sm text-muted">
                      Click a block in the email body or the preview to edit its words.
                    </p>
                  ) : null}
                  {activeBlock?.type === "heading" ? (
                    <Input
                      label="Heading text"
                      value={activeBlock.text}
                      maxLength={160}
                      onFocus={(event) =>
                        trackCaret(`blocks.${selectedBlock}.text`, event.currentTarget)
                      }
                      onSelect={(event) =>
                        trackCaret(`blocks.${selectedBlock}.text`, event.currentTarget)
                      }
                      onChange={(event) =>
                        updateBlockField(selectedBlock ?? 0, "text", event.target.value)
                      }
                    />
                  ) : null}
                  {activeBlock?.type === "text" ? (
                    <Textarea
                      label="Text"
                      value={activeBlock.text}
                      maxLength={4000}
                      rows={5}
                      onFocus={(event) =>
                        trackCaret(`blocks.${selectedBlock}.text`, event.currentTarget)
                      }
                      onSelect={(event) =>
                        trackCaret(`blocks.${selectedBlock}.text`, event.currentTarget)
                      }
                      onChange={(event) =>
                        updateBlockField(selectedBlock ?? 0, "text", event.target.value)
                      }
                    />
                  ) : null}
                  {activeBlock?.type === "button" ? (
                    <div className="grid gap-3">
                      <Input
                        label="Button label"
                        value={activeBlock.label}
                        maxLength={80}
                        onFocus={(event) =>
                          trackCaret(`blocks.${selectedBlock}.label`, event.currentTarget)
                        }
                        onSelect={(event) =>
                          trackCaret(`blocks.${selectedBlock}.label`, event.currentTarget)
                        }
                        onChange={(event) =>
                          updateBlockField(selectedBlock ?? 0, "label", event.target.value)
                        }
                      />
                      <Input
                        label="Button link"
                        value={activeBlock.url}
                        maxLength={500}
                        hint="Use a full link, or a merge field such as {{business.booking_link}}."
                        onFocus={(event) =>
                          trackCaret(`blocks.${selectedBlock}.url`, event.currentTarget)
                        }
                        onSelect={(event) =>
                          trackCaret(`blocks.${selectedBlock}.url`, event.currentTarget)
                        }
                        onChange={(event) =>
                          updateBlockField(selectedBlock ?? 0, "url", event.target.value)
                        }
                      />
                    </div>
                  ) : null}
                  {activeBlock?.type === "footer" ? (
                    <Textarea
                      label="Footer"
                      value={activeBlock.text}
                      maxLength={500}
                      rows={3}
                      onFocus={(event) =>
                        trackCaret(`blocks.${selectedBlock}.text`, event.currentTarget)
                      }
                      onSelect={(event) =>
                        trackCaret(`blocks.${selectedBlock}.text`, event.currentTarget)
                      }
                      onChange={(event) =>
                        updateBlockField(selectedBlock ?? 0, "text", event.target.value)
                      }
                    />
                  ) : null}
                  {activeBlock?.type === "logo" ? (
                    <p className="text-sm text-muted">
                      {business.logoUrl
                        ? "The saved business logo shows here."
                        : "No logo is saved yet, so your business name shows here."}
                    </p>
                  ) : null}
                  {activeBlock?.type === "image" && selectedBlock !== null ? (
                    <div className="grid gap-3">
                      <div className="flex flex-wrap items-start gap-3">
                        <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-control border border-hairline bg-surface">
                          {activeBlock.url && !failedImages[activeBlock.url] ? (
                            <img
                              src={activeBlock.url}
                              alt={activeBlock.alt.trim() || "Image"}
                              className="size-full object-contain"
                              onError={() =>
                                setFailedImages((current) => ({
                                  ...current,
                                  [activeBlock.url]: true,
                                }))
                              }
                            />
                          ) : (
                            <ImagePlus className="size-5 text-muted" aria-hidden />
                          )}
                        </div>
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <label
                            className={cn(
                              "touch-target inline-flex min-h-11 cursor-pointer items-center justify-center rounded-control border border-hairline bg-surface px-3 text-sm font-medium text-ink hover:bg-raised focus-within:ring-2 focus-within:ring-accent",
                              uploadingBlock !== null || !canWrite
                                ? "pointer-events-none opacity-50"
                                : "",
                            )}
                          >
                            <span>{EMAIL_IMAGE_COPY.chooseImage}</span>
                            <input
                              type="file"
                              accept={EMAIL_IMAGE_ACCEPT}
                              className="sr-only"
                              disabled={uploadingBlock !== null || !canWrite}
                              aria-label={EMAIL_IMAGE_COPY.chooseImage}
                              onChange={(event) => {
                                const file = event.target.files?.[0] ?? null;
                                event.target.value = "";
                                if (selectedBlock !== null) void chooseImage(selectedBlock, file);
                              }}
                            />
                          </label>
                          {uploadingBlock === selectedBlock ? (
                            <p role="status" className="text-xs text-muted">
                              {EMAIL_IMAGE_COPY.uploading}
                            </p>
                          ) : null}
                          {!activeBlock.url ? (
                            <p className="text-xs text-muted">{EMAIL_IMAGE_COPY.noImageDetail}</p>
                          ) : failedImages[activeBlock.url] ? (
                            <p className="text-xs text-muted">{EMAIL_IMAGE_COPY.missingDetail}</p>
                          ) : null}
                        </div>
                      </div>
                      <Input
                        label={EMAIL_IMAGE_COPY.altLabel}
                        value={activeBlock.alt}
                        maxLength={160}
                        hint={EMAIL_IMAGE_COPY.altHint}
                        onFocus={(event) =>
                          trackCaret(`blocks.${selectedBlock}.alt`, event.currentTarget)
                        }
                        onSelect={(event) =>
                          trackCaret(`blocks.${selectedBlock}.alt`, event.currentTarget)
                        }
                        onChange={(event) =>
                          updateBlockField(selectedBlock, "alt", event.target.value)
                        }
                      />
                      <Select
                        label={EMAIL_IMAGE_COPY.widthLabel}
                        value={activeBlock.width}
                        options={EMAIL_IMAGE_WIDTHS.map((option) => ({
                          value: option.id,
                          label: option.label,
                        }))}
                        onChange={(value) => updateBlockField(selectedBlock, "width", value)}
                      />
                      <Input
                        label={EMAIL_IMAGE_COPY.linkLabel}
                        value={activeBlock.link}
                        maxLength={500}
                        hint={EMAIL_IMAGE_COPY.linkHint}
                        onFocus={(event) =>
                          trackCaret(`blocks.${selectedBlock}.link`, event.currentTarget)
                        }
                        onSelect={(event) =>
                          trackCaret(`blocks.${selectedBlock}.link`, event.currentTarget)
                        }
                        onChange={(event) =>
                          updateBlockField(selectedBlock, "link", event.target.value)
                        }
                      />
                    </div>
                  ) : null}
                  {activeBlock?.type === "spacer" && selectedBlock !== null ? (
                    <Select
                      label={EMAIL_IMAGE_COPY.sizeLabel}
                      value={activeBlock.size}
                      options={EMAIL_SPACER_SIZES.map((option) => ({
                        value: option.id,
                        label: option.label,
                      }))}
                      onChange={(value) => updateBlockField(selectedBlock, "size", value)}
                    />
                  ) : null}
                  {activeBlock?.type === "divider" ? (
                    <p className="text-sm text-muted">
                      A thin line separates the parts of the email. It has no words.
                    </p>
                  ) : null}
                </CardBody>
              </Card>

              <TemplatePreview
                selected
                bodyEmpty={emailTemplateBodyIsEmpty(draft)}
                preview={preview}
                pending={previewPending}
                error={previewError}
                onSelectBlock={(index) => {
                  if (index >= 0 && index < draft.blocks.length) setSelectedBlock(index);
                }}
              />
            </div>

            <div className="min-w-0 space-y-2 rounded-control border border-hairline p-3 lg:col-span-2 lg:row-start-2 xl:col-start-1 xl:col-end-3 xl:row-start-2">
              <h3 className="text-sm font-semibold text-ink">Merge fields</h3>
              <p className="text-xs text-muted">
                Put the cursor in the subject or a block, then press Insert. The preview uses
                sample details and your saved business facts.
              </p>
              <ul className="divide-y divide-hairline">
                {MERGE_TAGS.map((tag) => (
                  <li key={tag.tag} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-ink">{tag.label}</p>
                      <code className="text-xs text-muted wrap-anywhere">{tag.tag}</code>
                      <p className="text-xs text-muted wrap-anywhere">{tag.description}</p>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Insert ${tag.label}`}
                      onClick={() => insertTag(tag.tag)}
                    >
                      Insert
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {error ? (
            <p role="alert" className="text-sm text-danger wrap-anywhere">
              {error}
            </p>
          ) : null}
          {notice ? <p className="text-sm text-ok">{notice}</p> : null}

          <div className="flex flex-wrap justify-end gap-2">
            {selectedId && canWrite ? (
              <>
                <Button
                  variant="ghost"
                  icon={<Copy className="size-4" aria-hidden />}
                  onClick={duplicateTemplate}
                  disabled={duplicatePending}
                >
                  {duplicatePending ? "Copying" : "Duplicate template"}
                </Button>
                <Button
                  variant="ghost"
                  icon={<Trash2 className="size-4" aria-hidden />}
                  onClick={() => setDeleteOpen(true)}
                  disabled={duplicatePending}
                >
                  Delete template
                </Button>
              </>
            ) : null}
            <Button
              variant="secondary"
              icon={<Send className="size-4" aria-hidden />}
              onClick={sendTest}
              disabled={!canWrite || testPending || duplicatePending}
            >
              {testPending ? "Sending" : "Send test email"}
            </Button>
            <Button
              variant="primary"
              icon={<Save className="size-4" aria-hidden />}
              onClick={save}
              disabled={!canWrite || savePending || duplicatePending}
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
        open={pendingDesign !== null}
        title="Replace the blocks?"
        description="This replaces the blocks in the editor. Your template name, kind and subject stay as they are. Your saved template stays as it is until you press Save template. Any unsaved changes in the blocks are replaced."
        confirmLabel="Replace blocks"
        destructive={false}
        onConfirm={() => {
          if (pendingDesign) applyDesign(pendingDesign);
        }}
        onClose={() => setPendingDesign(null)}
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
