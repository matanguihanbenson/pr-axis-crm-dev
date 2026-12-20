"use client";

import { useRef, useState, useTransition, type ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import { Download, Paperclip } from "lucide-react";
import { deleteRecordFileAction, uploadRecordFileAction } from "@/app/(client)/files/actions";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import type { RecordFile } from "@/lib/db/record-files";
import { formatFileSize, INVOICE_FILE_ACCEPT, validateInvoiceFile } from "@/lib/invoice-files";
import { RECORD_FILE, recordFileHref, type RecordFileTarget } from "@/lib/record-files";
import { formatRelative } from "@/lib/utils/format";
import { toastFailed } from "@/lib/toast";

/**
 * Files on one person or one company. The owner adds and removes; a Member
 * reads and downloads. A file appears only after the server confirms it.
 */
export function RecordFiles({
  target,
  files,
  canWrite,
  storageReady = true,
}: {
  target: RecordFileTarget;
  files: RecordFile[];
  canWrite: boolean;
  storageReady?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [confirmFile, setConfirmFile] = useState<RecordFile | null>(null);

  function onPick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;

    const check = validateInvoiceFile(file);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    setError(null);

    startTransition(async () => {
      const loading = toast.show({ type: "loading", title: RECORD_FILE.adding, duration: null });
      const form = new FormData();
      form.append("file", file);
      try {
        const result = await uploadRecordFileAction(target, form);
        if (result.error) {
          setError(result.error);
          toast.show(toastFailed("upload the file", result.error));
          return;
        }
        toast.show({
          type: "success",
          title: RECORD_FILE.uploaded,
          message: RECORD_FILE.uploadedDetail,
          icon: Paperclip,
        });
        router.refresh();
      } catch {
        setError(RECORD_FILE.failed);
        toast.show(toastFailed("upload the file", RECORD_FILE.failed));
      } finally {
        if (loading) toast.dismiss(loading);
      }
    });
  }

  async function removeFile(file: RecordFile) {
    setError(null);
    try {
      const result = await deleteRecordFileAction(file.id);
      if (result.error) {
        setError(result.error);
        toast.show(toastFailed("remove the file", result.error));
        return;
      }
      toast.show({ type: "success", title: RECORD_FILE.removed, message: RECORD_FILE.removedDetail });
      router.refresh();
    } catch {
      setError(RECORD_FILE.removeFailed);
      toast.show(toastFailed("remove the file", RECORD_FILE.removeFailed));
    }
  }

  const addButton = canWrite && storageReady ? (
    <>
      <input
        ref={inputRef}
        type="file"
        className="sr-only"
        accept={INVOICE_FILE_ACCEPT}
        aria-label={RECORD_FILE.add}
        onChange={onPick}
      />
      <Button
        type="button"
        size="sm"
        variant="secondary"
        className="min-h-11"
        disabled={pending}
        isLoading={pending}
        onClick={() => inputRef.current?.click()}
      >
        {pending ? RECORD_FILE.adding : RECORD_FILE.add}
      </Button>
    </>
  ) : null;

  return (
    <Card>
      <CardHeader
        title={RECORD_FILE.title}
        icon={<Paperclip className="size-4" aria-hidden />}
        description={RECORD_FILE.support}
        action={files.length > 0 ? addButton : null}
      />
      <CardBody className="space-y-3 border-t border-hairline">
        {!storageReady ? (
          <p role="status" className="text-xs text-muted">
            {RECORD_FILE.notConfigured}
          </p>
        ) : null}

        {files.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted">{RECORD_FILE.empty}</p>
            {addButton}
          </div>
        ) : (
          <ul className="divide-y divide-hairline">
            {files.map((file) => (
              <li
                key={file.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink wrap-anywhere">{file.name}</p>
                  <p className="text-xs tabular-nums text-muted">
                    {formatFileSize(file.sizeBytes)} · {file.addedByName ?? "Team member"} ·{" "}
                    {formatRelative(file.createdAt)}
                  </p>
                </div>
                {storageReady ? (
                  <div className="flex flex-wrap items-center gap-1">
                    <Button
                      href={recordFileHref(file.id)}
                      size="sm"
                      variant="secondary"
                      icon={<Download className="size-3.5" aria-hidden />}
                      className="min-h-11"
                    >
                      {RECORD_FILE.download}
                    </Button>
                    {canWrite ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="min-h-11"
                        onClick={() => setConfirmFile(file)}
                      >
                        {RECORD_FILE.remove}
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}

        {error ? (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        ) : null}
      </CardBody>

      {canWrite && storageReady && files.length > 0 ? (
        <ConfirmDialog
          open={confirmFile !== null}
          title={RECORD_FILE.removeTitle}
          description={confirmFile ? RECORD_FILE.removeDescription(confirmFile.name) : ""}
          confirmLabel={RECORD_FILE.removeConfirm}
          onConfirm={async () => {
            if (confirmFile) await removeFile(confirmFile);
          }}
          onClose={() => setConfirmFile(null)}
        />
      ) : null}
    </Card>
  );
}
