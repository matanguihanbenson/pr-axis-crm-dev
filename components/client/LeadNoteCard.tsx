"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveLeadNoteAction } from "@/app/(client)/leads/actions";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Input";
import { useToast } from "@/components/shared/useToast";

/**
 * The one note on a lead. The lead keeps a single note field, so a save
 * replaces the text the page showed and the reader is told the note was saved.
 */
export function LeadNoteCard({
  leadId,
  note,
}: {
  leadId: string;
  note: string | null;
}) {
  const [text, setText] = useState(note ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const toast = useToast();
  const router = useRouter();

  function save() {
    start(async () => {
      const result = await saveLeadNoteAction(leadId, text);
      if (result.error) {
        setError(result.error);
        toast.error("Not saved", result.error);
        return;
      }
      setError(null);
      toast.success("Note saved");
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader title="Notes" description="One note, kept on this lead." />
      <CardBody className="space-y-3 border-t border-hairline">
        <Textarea
          label="Note"
          value={text}
          maxLength={2000}
          onChange={(event) => setText(event.target.value)}
          error={error ?? undefined}
          placeholder="What you learned, and what comes next"
        />
        <div className="flex justify-end">
          <Button type="button" size="sm" isLoading={pending} onClick={save}>
            Save note
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}
