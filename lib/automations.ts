import { z } from "zod";

/**
 * Shared automation rules for the Automations page, the server actions and the
 * runner. A step is one action: send a saved template email, or add a note to
 * the record that triggered the automation.
 */

export const AUTOMATION_TRIGGER_TYPES = [
  "new_lead",
  "booking_created",
  "deal_won",
] as const;

export type AutomationTrigger = (typeof AUTOMATION_TRIGGER_TYPES)[number];

export const AUTOMATION_TRIGGER_OPTIONS: Array<{
  value: AutomationTrigger;
  label: string;
  description: string;
}> = [
  {
    value: "new_lead",
    label: "New lead or contact",
    description: "Runs when a new inquiry or contact is created.",
  },
  {
    value: "booking_created",
    label: "Booking created",
    description: "Runs when a new booking is created.",
  },
  {
    value: "deal_won",
    label: "Deal marked won",
    description: "Runs when a deal is marked won.",
  },
];

export const AUTOMATION_MAX_DELAY_MINUTES = 43200;
export const AUTOMATION_MAX_STEPS = 20;
export const AUTOMATION_NOTE_MAX = 1000;

export const TEMPLATE_REQUIRED_MESSAGE =
  "Pick a template email before you save. If you have no template email, create one in Settings, Email.";

export const AUTOMATION_FORM = {
  title: "New automation",
  editTitle: "Edit automation",
  saving: "Saving the automation...",
  saved: "Automation saved",
  deleted: "Automation deleted",
  saveFailed: "The automation was not saved. Try again.",
  deleteFailed: "The automation was not deleted. Try again.",
  nameRequired: "Add a name for this automation.",
  stepsRequired: "Add at least one step before you save.",
  noteRequired: "Add the note text before you save.",
  delayRequired: "Enter the number of minutes to wait.",
  notAdmin: "You do not have permission to change automations.",
} as const;

export const automationStepSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("send_email"),
    templateId: z.string().trim().uuid(TEMPLATE_REQUIRED_MESSAGE),
  }),
  z.object({
    action: z.literal("add_note"),
    text: z
      .string()
      .trim()
      .min(1, AUTOMATION_FORM.noteRequired)
      .max(AUTOMATION_NOTE_MAX, `Keep the note text to ${AUTOMATION_NOTE_MAX} characters or fewer.`),
  }),
]);

export type AutomationStep = z.infer<typeof automationStepSchema>;

export const automationSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, AUTOMATION_FORM.nameRequired)
    .max(80, "Keep the automation name to 80 characters or fewer."),
  triggerType: z.enum(AUTOMATION_TRIGGER_TYPES),
  delayMinutes: z
    .number()
    .int()
    .min(0, AUTOMATION_FORM.delayRequired)
    .max(AUTOMATION_MAX_DELAY_MINUTES, "The delay can be at most 30 days."),
  steps: z
    .array(automationStepSchema)
    .min(1, AUTOMATION_FORM.stepsRequired)
    .max(AUTOMATION_MAX_STEPS, `Keep the automation to ${AUTOMATION_MAX_STEPS} steps or fewer.`),
});

export type AutomationInput = z.infer<typeof automationSchema>;

export type AutomationFormErrors = Record<string, string>;

export function validateAutomationInput(
  input: unknown,
): { ok: true; data: AutomationInput } | { ok: false; errors: AutomationFormErrors } {
  const parsed = automationSchema.safeParse(input);
  if (parsed.success) return { ok: true, data: parsed.data };

  const errors: AutomationFormErrors = {};
  for (const issue of parsed.error.issues) {
    const path = issue.path.join(".");
    if (!errors[path]) errors[path] = issue.message;
  }
  if (Object.keys(errors).length === 0) errors.form = "Check the automation and try again.";
  return { ok: false, errors };
}

export function triggerLabel(trigger: AutomationTrigger): string {
  return (
    AUTOMATION_TRIGGER_OPTIONS.find((option) => option.value === trigger)?.label ?? "Automation"
  );
}

export function timingLabel(delayMinutes: number): string {
  if (delayMinutes <= 0) return "Immediately";
  if (delayMinutes === 1) return "After 1 minute";
  if (delayMinutes % 1440 === 0) {
    const days = delayMinutes / 1440;
    return `After ${days} ${days === 1 ? "day" : "days"}`;
  }
  if (delayMinutes % 60 === 0) {
    const hours = delayMinutes / 60;
    return `After ${hours} ${hours === 1 ? "hour" : "hours"}`;
  }
  return `After ${delayMinutes} minutes`;
}

export function stepSummary(
  steps: AutomationStep[],
  templateNames: Record<string, string>,
): string {
  const parts = steps.map((step) => {
    if (step.action === "send_email") {
      const name = templateNames[step.templateId];
      return `Send email: ${name ?? "Deleted template"}`;
    }
    const text = step.text.trim();
    const short = text.length > 60 ? `${text.slice(0, 57)}...` : text;
    return `Add note: ${short}`;
  });
  return parts.join(" then ");
}

export function automationSummary(
  automation: { triggerType: AutomationTrigger; delayMinutes: number; steps: AutomationStep[] },
  templateNames: Record<string, string>,
): string {
  const timing = automation.delayMinutes > 0 ? `, ${timingLabel(automation.delayMinutes).toLowerCase()}` : "";
  return `${triggerLabel(automation.triggerType)}${timing}: ${stepSummary(automation.steps, templateNames)}`;
}
