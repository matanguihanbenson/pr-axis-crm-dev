"use client";

import { useRef, useState, useTransition, type ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import {
  addInvoiceFilesAction,
  removeInvoiceFileAction,
} from "@/app/(client)/invoices/actions";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { PlanLimitLine } from "@/components/shared/PlanLimitLine";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import type { CustomerInvoiceFile } from "@/lib/db/customer-invoice-files";
import type { PlanLimitLineModel } from "@/lib/limits";
import {
  formatFileSize,
  INVOICE_FILE,
  INVOICE_FILE_ACCEPT,
  validateInvoiceFile,
} from "@/lib/invoice-files";
import { formatDate } from "@/lib/utils/format";

/**
 * Files on one invoice. Owners can add or remove; a Member sees the list and
 * can download. Nothing here is shown on the public invoice link.
 */
export function InvoiceFiles({
  invoiceId,
  files,
  canWrite,
  storageReady = true,
  limitLine = null,
}: {
  invoiceId: string;
  files: CustomerInvoiceFile[];
  canWrite: boolean;
  storageReady?: boolean;
  limitLine?: PlanLimitLineModel | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [confirmFile, setConfirmFile] = useState<CustomerInvoiceFile | null>(null);

  function onPick(event: ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    if (picked.length === 0) return;

    for (const file of picked) {
      const check = validateInvoiceFile(file);
      if (!check.ok) {
        setError(check.error);
        return;
      }
    }
    setError(null);

    startTransition(async () => {
      const form = new FormData();
      for (const file of picked) form.append("files", file);
      try {
        const result = await addInvoiceFilesAction(invoiceId, form);
        if (result.error) {
          setError(result.error);
          toast.error("Not saved", result.error);
          return;
        }
        toast.success(INVOICE_FILE.added, INVOICE_FILE.addedDetail);
        router.refresh();
      } catch {
        setError(INVOICE_FILE.failed);
        toast.error("Not saved", INVOICE_FILE.failed);
      }
    });
  }

  async function removeFile(file: CustomerInvoiceFile) {
    setError(null);
    try {
      const result = await removeInvoiceFileAction(file.id);
      if (result.error) {
        setError(result.error);
        toast.error("Not removed", result.error);
        return;
      }
      toast.success(INVOICE_FILE.removed, INVOICE_FILE.removedDetail);
      router.refresh();
    } catch {
      setError(INVOICE_FILE.removeFailed);
      toast.error("Not removed", INVOICE_FILE.removeFailed);
    }
  }

  return (
    <section className="space-y-3 border-t border-hairline pt-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-ink">{INVOICE_FILE.title}</h2>
          <p className="text-xs text-muted">{INVOICE_FILE.support}</p>
        </div>
        {canWrite && storageReady ? (
          <>
            <input
              ref={inputRef}
              type="file"
              multiple
              className="sr-only"
              accept={INVOICE_FILE_ACCEPT}
              aria-label={INVOICE_FILE.add}
              onChange={onPick}
            />
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="min-h-11 sm:min-h-0"
              disabled={pending}
              isLoading={pending}
              onClick={() => inputRef.current?.click()}
            >
              {pending ? INVOICE_FILE.adding : INVOICE_FILE.add}
            </Button>
          </>
        ) : null}
      </div>

      <PlanLimitLine line={limitLine} />

      {!storageReady ? (
        <p role="status" className="text-xs text-muted">
          {INVOICE_FILE.notConfigured}
        </p>
      ) : null}

      {files.length === 0 ? (
        <p className="text-xs text-muted">{INVOICE_FILE.empty}</p>
      ) : (
        <ul className="divide-y divide-hairline rounded-control border border-hairline">
          {files.map((file) => {
            const unavailable = file.storageBackend !== "r2";
            return (
              <li
                key={file.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm"
              >
                <div className="min-w-0">
                  <p className="font-medium text-ink wrap-anywhere">{file.name}</p>
                  <p className="text-xs tabular-nums text-muted">
                    {formatFileSize(file.sizeBytes)} · Added {formatDate(file.addedOn, "UTC")}
                  </p>
                  {unavailable ? (
                    <p className="text-xs text-muted">{INVOICE_FILE.unavailable}</p>
                  ) : null}
                </div>
                {storageReady && !unavailable ? (
                  <div className="flex flex-wrap items-center gap-1">
                    <Button
                      href={`/invoices/files/${file.id}`}
                      size="sm"
                      variant="secondary"
                      className="min-h-11 sm:min-h-0"
                    >
                      {INVOICE_FILE.download}
                    </Button>
                    {canWrite ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="min-h-11 sm:min-h-0"
                        onClick={() => setConfirmFile(file)}
                        disabled={pending}
                      >
                        {INVOICE_FILE.remove}
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}

      {canWrite && storageReady && files.some((file) => file.storageBackend === "r2") ? (
        <ConfirmDialog
          open={confirmFile !== null}
          title={INVOICE_FILE.removeTitle}
          description={confirmFile ? INVOICE_FILE.removeDescription(confirmFile.name) : ""}
          confirmLabel={INVOICE_FILE.removeConfirm}
          onConfirm={async () => {
            if (confirmFile) await removeFile(confirmFile);
          }}
          onClose={() => setConfirmFile(null)}
        />
      ) : null}
    </section>
  );
}
