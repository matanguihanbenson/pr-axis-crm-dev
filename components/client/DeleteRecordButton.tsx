"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { deleteRecordAction } from "@/app/(client)/settings/recently-deleted/actions";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import {
  deleteConfirmBody,
  deleteConfirmTitle,
  RECENTLY_DELETED_DELETE,
  type RecentlyDeletedType,
} from "@/lib/recently-deleted";

/**
 * The one Delete button for a project, invoice or quote. It moves the record to
 * Recently deleted, so the confirm says where it goes and when it comes back.
 */
export function DeleteRecordButton({
  type,
  id,
  name,
  wasSent = false,
  redirectTo,
  size = "sm",
}: {
  type: RecentlyDeletedType;
  id: string;
  name: string;
  wasSent?: boolean;
  redirectTo: string;
  size?: "sm" | "md";
}) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function run() {
    if (busy) return;
    setBusy(true);
    const result = await deleteRecordAction(type, id);
    setBusy(false);
    if (result.error || !result.message) {
      toast.error(RECENTLY_DELETED_DELETE.failedTitle, result.error ?? RECENTLY_DELETED_DELETE.failed);
      return;
    }
    toast.success(RECENTLY_DELETED_DELETE.confirm, result.message);
    router.push(redirectTo);
    router.refresh();
  }

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size={size}
        className="min-h-11"
        icon={<Trash2 className="size-4" aria-hidden />}
        onClick={() => setOpen(true)}
        disabled={busy}
      >
        Delete
      </Button>
      <ConfirmDialog
        open={open}
        title={deleteConfirmTitle(name)}
        description={deleteConfirmBody(type, wasSent)}
        confirmLabel={RECENTLY_DELETED_DELETE.confirm}
        destructive
        onConfirm={() => void run()}
        onClose={() => setOpen(false)}
      />
    </>
  );
}
