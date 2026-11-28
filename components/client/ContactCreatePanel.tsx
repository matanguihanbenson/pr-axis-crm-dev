"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ContactForm } from "@/components/client/ContactForm";
import { InfoPopover } from "@/components/shared/InfoPopover";
import type { PipelineStage } from "@/lib/db/types";

export function ContactCreatePanel({ stages }: { stages: PipelineStage[] }) {
  const [open, setOpen] = useState(false);

  return (
    <Card>
      <CardHeader
        title="Add a contact"
        description="Use this for a walk-in, a referral, or someone you met on a job."
        action={
          <div className="flex items-center gap-2">
            <InfoPopover
              title="Adding a contact"
              label="Add a contact"
              body="A contact is one person you talk to about work. Add their name and phone, and the system keeps every message, booking, and note with them. You can edit or delete them later."
              align="end"
            />
            <Button variant={open ? "ghost" : "secondary"} onClick={() => setOpen(!open)}>
              {open ? "Close" : "Add contact"}
            </Button>
          </div>
        }
      />
      {open ? (
        <CardBody className="border-t border-hairline pt-4">
          <ContactForm stages={stages} mode="create" onCancel={() => setOpen(false)} />
        </CardBody>
      ) : null}
    </Card>
  );
}
