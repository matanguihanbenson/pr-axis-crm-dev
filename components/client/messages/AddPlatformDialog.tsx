"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/shared/Modal";

export function AddPlatformDialog() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" icon={<Plus aria-hidden />} variant="secondary" onClick={() => setOpen(true)}>
        Add platform
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Add platform"
        description="Manage available accounts in Connections."
      >
        <p className="mb-4 text-sm text-muted">
          Messenger, Instagram, Telegram, WhatsApp and website inquiry inboxes are planned.
        </p>
        <Button href="/settings?tab=connections">Open connections</Button>
      </Modal>
    </>
  );
}
