import { z } from "zod";

export const followUpChange = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("save"),
    description: z.string().trim().min(1).max(200),
    due: z.iso.date(),
    owner: z.uuid(),
  }),
  z.object({
    kind: z.literal("complete"),
    outcome: z.string().trim().min(1).max(500),
  }),
]);

export function followUpFields(change: z.infer<typeof followUpChange>) {
  return change.kind === "save"
    ? {
        next_action: change.description,
        action_due: change.due,
        action_owner: change.owner,
      }
    : {
        next_action: null,
        action_due: null,
        action_owner: null,
        last_follow_up_outcome: change.outcome,
      };
}

export function dueGroup(due: string, today: string) {
  return due < today ? "Overdue" : due === today ? "Due today" : "Upcoming";
}
