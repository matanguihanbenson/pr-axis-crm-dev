"use client";

import { useState } from "react";
import { Monitor, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import {
  EMAIL_PREVIEW_EMPTY,
  EMAIL_PREVIEW_SAMPLE_LINE,
  EMAIL_PREVIEW_WIDTHS,
  emailPreviewMissingLine,
  type EmailPreviewWidth,
  type EmailTemplatePreviewData,
} from "@/lib/email-templates";

export function TemplatePreview({
  selected,
  bodyEmpty,
  preview,
  pending,
  error,
  onSelectBlock,
}: {
  selected: boolean;
  bodyEmpty: boolean;
  preview: EmailTemplatePreviewData | null;
  pending: boolean;
  error: string | null;
  onSelectBlock?: (index: number) => void;
}) {
  const [previewWidth, setPreviewWidth] = useState<EmailPreviewWidth>("desktop");
  const previewFrame =
    EMAIL_PREVIEW_WIDTHS.find((option) => option.id === previewWidth) ?? EMAIL_PREVIEW_WIDTHS[1];
  const missingLine = preview ? emailPreviewMissingLine(preview.missingFields) : null;

  function attachPreviewClicks(frame: HTMLIFrameElement) {
    if (!onSelectBlock) return;
    let document: Document | null = null;
    try {
      document = frame.contentDocument;
    } catch {
      return;
    }
    if (!document) return;
    document.addEventListener("click", (event) => {
      const target = event.target as { closest?: (selector: string) => Element | null } | null;
      const holder =
        target && typeof target.closest === "function"
          ? target.closest("[class*='email-block-']")
          : null;
      const match = /(?:^|\s)email-block-(\d+)(?:\s|$)/.exec(holder?.getAttribute("class") ?? "");
      if (!match) return;
      event.preventDefault();
      const index = Number(match[1]);
      if (Number.isInteger(index)) onSelectBlock(index);
    });
  }

  return (
    <Card className="lg:flex lg:min-h-0 lg:flex-1 lg:flex-col">
      <CardHeader
        title="Preview"
        description={
          selected
            ? "Subject and body update as you edit. Click a block in the preview to edit it."
            : undefined
        }
        action={pending ? <span className="text-xs text-muted">Updating...</span> : undefined}
      />
      <CardBody className="space-y-2 border-t border-hairline lg:flex lg:min-h-0 lg:flex-1 lg:flex-col">
        {!selected ? (
          <p className="text-sm text-muted">{EMAIL_PREVIEW_EMPTY.noSelection}</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted">Preview width</span>
              {EMAIL_PREVIEW_WIDTHS.map((option) => (
                <Button
                  key={option.id}
                  size="sm"
                  variant={previewWidth === option.id ? "primary" : "secondary"}
                  aria-pressed={previewWidth === option.id}
                  icon={
                    option.id === "phone" ? (
                      <Smartphone className="size-4" aria-hidden />
                    ) : (
                      <Monitor className="size-4" aria-hidden />
                    )
                  }
                  onClick={() => setPreviewWidth(option.id)}
                >
                  {option.label}
                </Button>
              ))}
            </div>
            <p className="text-xs text-muted">{EMAIL_PREVIEW_SAMPLE_LINE}</p>
            {error ? (
              <p role="alert" className="text-sm text-danger wrap-anywhere">
                {error}
              </p>
            ) : null}
            {bodyEmpty ? (
              <p className="rounded-control border border-hairline bg-raised p-3 text-sm text-muted">
                {EMAIL_PREVIEW_EMPTY.noBody}
              </p>
            ) : preview ? (
              <>
                {missingLine ? (
                  <p
                    role="status"
                    className="rounded-control border border-warn/30 bg-warn/10 px-3 py-2 text-xs text-warn"
                  >
                    {missingLine}
                  </p>
                ) : null}
                {preview.unknownTags.length > 0 ? (
                  <p
                    role="status"
                    className="rounded-control border border-warn/30 bg-warn/10 px-3 py-2 text-xs text-warn"
                  >
                    Unknown tags stay as typed: {preview.unknownTags.join(", ")}.
                  </p>
                ) : null}
                <p
                  className={`text-xs wrap-anywhere ${
                    preview.subject.trim() ? "text-muted" : "text-warn"
                  }`}
                >
                  {preview.subject.trim()
                    ? `Subject: ${preview.subject}`
                    : EMAIL_PREVIEW_EMPTY.noSubject}
                </p>
                <div className="overflow-x-auto rounded-control border border-hairline bg-white lg:min-h-0 lg:flex-1 lg:overflow-auto">
                  <iframe
                    title="Email preview"
                    sandbox="allow-same-origin"
                    srcDoc={preview.html}
                    onLoad={(event) => attachPreviewClicks(event.currentTarget)}
                    className={`mx-auto block h-[32rem] max-w-none lg:h-full lg:min-h-[18rem] ${previewFrame.className}`}
                  />
                </div>
              </>
            ) : (
              <p className="text-sm text-muted">
                {pending
                  ? "Building the preview from what you typed."
                  : "The preview is not ready yet."}
              </p>
            )}
          </>
        )}
      </CardBody>
    </Card>
  );
}
