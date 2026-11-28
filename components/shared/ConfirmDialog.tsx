"use client";

import { useTransition, type ReactNode } from "react";
import { Modal } from "@/components/shared/Modal";
import { Button } from "@/components/ui/Button";

/**
 * The one confirm dialog. A destructive action always goes through this, never
 * a browser confirm and never a second dialog implementation.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Delete",
  onConfirm,
  onClose,
  destructive = true,
  confirmDisabled = false,
  children,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  onConfirm: () => Promise<void> | void;
  onClose: () => void;
  destructive?: boolean;
  /** For a dialog that asks for a typed name: the button waits for the right text. */
  confirmDisabled?: boolean;
  children?: ReactNode;
}) {
  const [pending, startTransition] = useTransition();

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      width={400}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button
            variant={destructive ? "danger" : "primary"}
            disabled={pending || confirmDisabled}
            onClick={() => {
              startTransition(async () => {
                await onConfirm();
                onClose();
              });
            }}
          >
            {pending ? "Working" : confirmLabel}
          </Button>
        </>
      }
    >
      {children}
    </Modal>
  );
}
