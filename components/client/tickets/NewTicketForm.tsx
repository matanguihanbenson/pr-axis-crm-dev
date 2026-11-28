"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createTicketAction } from "@/app/(client)/support/actions";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { Input, Select, Textarea } from "@/components/ui/Input";
import { TOAST_COPY } from "@/lib/toast";
import {
  RESPONSE_TARGET,
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  type TicketCategory,
  type TicketPriority,
} from "@/lib/tickets";

export function NewTicketForm({ defaultCategory = "General" }: { defaultCategory?: TicketCategory }) {
  const router = useRouter();
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const [priority, setPriority] = useState<TicketPriority>("Normal");
  const [pending, startTransition] = useTransition();

  return (
    <Card>
      <CardBody>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            const formData = new FormData(event.currentTarget);
            startTransition(async () => {
              setError(null);
              const result = await createTicketAction(formData);
              if (result.error) {
                setError(result.error);
                return;
              }
              if (result.ticketNumber !== null) {
                toast.show(TOAST_COPY.ticketSubmitted(result.ticketNumber, RESPONSE_TARGET[priority]));
              }
              if (result.ticketId) router.push(`/support/${result.ticketId}`);
            });
          }}
        >
          <Input label="Title" name="title" required hint="A short summary, for example: My automations stopped sending texts" />

          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              label="Category"
              name="category"
              required
              defaultValue={defaultCategory}
              options={TICKET_CATEGORIES.map((category) => ({ value: category, label: category }))}
            />
            <Select
              label="Priority"
              name="priority"
              required
              value={priority}
              onChange={(value) => setPriority(value as TicketPriority)}
              options={TICKET_PRIORITIES.map((value) => ({ value, label: value }))}
              hint="Urgent means your business is down. Use it only when you cannot work at all."
            />
          </div>

          <Textarea
            label="Description"
            name="description"
            required
            hint="Describe what happened, what you expected, and what you already tried. The more detail, the faster we can fix it."
          />

          <label className="block space-y-1">
            <span className="text-sm font-semibold text-ink">Attachments</span>
            <input
              type="file"
              name="files"
              multiple
              accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,text/csv,text/plain"
              className="block w-full text-sm text-muted file:mr-3 file:rounded-control file:border file:border-hairline file:bg-raised file:px-3 file:py-1.5 file:text-sm file:text-ink"
            />
            <span className="block text-xs text-muted">Up to 5 files, 10 MB each.</span>
          </label>

          {error ? (
            <p role="alert" className="text-xs text-danger">
              {error}
            </p>
          ) : null}

          <div className="flex justify-end">
            <Button type="submit" disabled={pending}>
              Submit
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}
