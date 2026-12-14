"use client";

import { useState, useTransition } from "react";
import { DateInput } from "@astryxdesign/core/DateInput";
import type { ISODateString } from "@astryxdesign/core/Calendar";
import { useRouter } from "next/navigation";
import { saveFollowUp } from "@/app/(client)/pipeline/actions";
import { Input, Select } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/shared/useToast";
import type { Opportunity } from "@/lib/db/types";
import { formatDate } from "@/lib/utils/format";

export function FollowUpEditor({
  opportunity,
  members,
  userId,
  compact = false,
}: {
  opportunity: Opportunity;
  members: Array<{ id: string; label: string }>;
  userId: string;
  compact?: boolean;
}) {
  const [pending, start] = useTransition();
  const [due, setDue] = useState(opportunity.action_due ?? "");
  const toast = useToast();
  const router = useRouter();
  function submit(input: unknown) {
    start(async () => {
      try {
        const result = await saveFollowUp(
          opportunity.id,
          opportunity.updated_at,
          input,
        );
        if (result.error) {
          toast.error("Not saved", result.error);
          return;
        }
        toast.success("Follow-up saved");
        router.refresh();
      } catch {
        toast.error("Not saved", "Refresh the opportunity and try again.");
      }
    });
  }
  return (
    <details id={`follow-up-${opportunity.id}`} className="mt-3 min-w-0 border-t border-hairline pt-2">
      <summary className="touch-target cursor-pointer text-sm font-medium wrap-anywhere text-accent hover:underline">
        {compact ? (opportunity.next_action ? "Edit or complete follow-up" : "Add follow-up")
          : opportunity.next_action
            ? `${opportunity.next_action} · ${opportunity.action_due ? formatDate(opportunity.action_due, "UTC") : "No date"}`
            : "Follow-up"}
      </summary>
      {opportunity.last_follow_up_outcome && (
        <p className="mt-2 text-xs wrap-anywhere text-muted">Last outcome: {opportunity.last_follow_up_outcome}</p>
      )}
      {!opportunity.closed_at && (
        <>
          <form
            className="mt-3 grid min-w-0 grid-cols-1 gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              submit({
                kind: "save",
                description: data.get("description"),
                owner: data.get("owner"),
                due,
              });
            }}
          >
            <Input
              label="Next action"
              name="description"
              defaultValue={opportunity.next_action ?? ""}
              maxLength={200}
              required
            />
            <DateInput
              label="Due date"
              value={(due || undefined) as ISODateString | undefined}
              onChange={(value) => setDue(value ?? "")}
              isRequired
            />
            <Select
              label="Assigned to"
              name="owner"
              defaultValue={opportunity.action_owner ?? userId}
              options={members.map((member) => ({
                value: member.id,
                label: member.label,
              }))}
              required
            />
            <Button type="submit" disabled={pending || !due}>
              Save follow-up
            </Button>
          </form>
          {opportunity.next_action && (
            <form
              className="mt-3 grid min-w-0 grid-cols-1 gap-3 border-t border-hairline pt-3"
              onSubmit={(event) => {
                event.preventDefault();
                submit({
                  kind: "complete",
                  outcome: new FormData(event.currentTarget).get("outcome"),
                });
              }}
            >
              <Input label="Outcome" name="outcome" maxLength={500} required />
              <Button type="submit" disabled={pending}>
                Complete follow-up
              </Button>
            </form>
          )}
        </>
      )}
    </details>
  );
}
