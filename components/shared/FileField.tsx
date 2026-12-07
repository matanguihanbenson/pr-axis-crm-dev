"use client";

import { FileInput } from "@astryxdesign/core/FileInput";
import { TICKET_ATTACHMENT_LIMITS, TICKET_ATTACHMENT_TYPES } from "@/lib/tickets";

/**
 * Astryx FileInput keeps the selection in its own state and clears its native
 * input after each pick, so the form owns the files and appends them to its
 * FormData on submit. The form is the single source of truth for what uploads.
 */
export function FileField({
  files,
  onFilesChange,
}: {
  files: File[];
  onFilesChange: (files: File[]) => void;
}) {
  return (
    <FileInput
      label="Attachments"
      description="Up to 5 files, 10 MB each."
      value={files}
      onChange={(next) =>
        onFilesChange(next === null ? [] : Array.isArray(next) ? next : [next])
      }
      accept={TICKET_ATTACHMENT_TYPES.join(",")}
      isMultiple
      maxFiles={TICKET_ATTACHMENT_LIMITS.maxFiles}
      maxSize={TICKET_ATTACHMENT_LIMITS.maxBytes}
    />
  );
}
