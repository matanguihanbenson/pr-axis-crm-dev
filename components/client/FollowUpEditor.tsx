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

export function FollowUpEditor({
  opportunity,
  members,
  userId,
}: {
  opportunity: Opportunity;
  members: Array<{ id: string; label: string }>;
  userId: string;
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
    <details id={`follow-up-${opportunity.id}`}>
      <summary>
        {opportunity.next_action
          ? `${opportunity.next_action} · ${opportunity.action_due}`
          : "Follow-up"}
      </summary>
      {opportunity.last_follow_up_outcome && (
        <p>Last outcome: {opportunity.last_follow_up_outcome}</p>
      )}
      {!opportunity.closed_at && (
        <>
          <form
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
