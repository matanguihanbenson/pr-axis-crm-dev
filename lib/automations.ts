import { z } from "zod";
import type { PlanFeatureKey } from "@/lib/limits";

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
  duplicateName: "You already have an automation with that name. Choose a new name.",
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

export type AutomationTemplateStep =
  | { action: "send_email" }
  | { action: "add_note"; text: string };

export type AutomationTemplate = {
  id: string;
  name: string;
  description: string;
  triggerType: AutomationTrigger;
  delayMinutes: number;
  steps: readonly AutomationTemplateStep[];
  requiredFeature?: PlanFeatureKey;
};

export const AUTOMATION_TEMPLATES: readonly AutomationTemplate[] = [
  {
    id: "welcome-new-lead",
    name: "Welcome a new lead",
    description: "Send a welcome email, then note that the lead needs a reply within one day.",
    triggerType: "new_lead",
    delayMinutes: 0,
    steps: [
      { action: "send_email" },
      { action: "add_note", text: "This lead needs a reply within one day." },
    ],
    requiredFeature: "automations",
  },
  {
    id: "confirm-booking",
    name: "Confirm a booking",
    description: "Send a template email with the visit details when a booking is made.",
    triggerType: "booking_created",
    delayMinutes: 0,
    steps: [{ action: "send_email" }],
    requiredFeature: "automations",
  },
  {
    id: "thank-customer-deal-won",
    name: "Thank the customer when a deal is won",
    description: "Send a thank-you email, then add a note to start the work.",
    triggerType: "deal_won",
    delayMinutes: 0,
    steps: [
      { action: "send_email" },
      { action: "add_note", text: "Start the work for this customer." },
    ],
    requiredFeature: "automations",
  },
];

export const AUTOMATION_TRIGGER_PLAN_FEATURE: Record<AutomationTrigger, PlanFeatureKey> = {
  new_lead: "automations",
  booking_created: "automations",
  deal_won: "automations",
};

export const AUTOMATION_ACTION_PLAN_FEATURE: Record<AutomationStep["action"], PlanFeatureKey> = {
  send_email: "automations",
  add_note: "automations",
};

export type AutomationPlanFeatures = Partial<Record<PlanFeatureKey, boolean>>;

export function templateAllowedByPlan(
  template: AutomationTemplate,
  features: AutomationPlanFeatures,
): boolean {
  const triggerFeature = template.requiredFeature ?? AUTOMATION_TRIGGER_PLAN_FEATURE[template.triggerType];
  if (features[triggerFeature] !== true) return false;
  return template.steps.every(
    (step) => features[AUTOMATION_ACTION_PLAN_FEATURE[step.action]] === true,
  );
}

export function allowedAutomationTemplates(
  features: AutomationPlanFeatures,
): readonly AutomationTemplate[] {
  return AUTOMATION_TEMPLATES.filter((template) => templateAllowedByPlan(template, features));
}

export function triggerPlanGateNote(
  trigger: AutomationTrigger,
  features: AutomationPlanFeatures,
): string | null {
  if (features[AUTOMATION_TRIGGER_PLAN_FEATURE[trigger]] === true) return null;
  return `${triggerLabel(trigger)} is not included in your plan. Upgrade to use this trigger.`;
}

export type AutomationTemplateFormValues = {
  name: string;
  triggerType: AutomationTrigger;
  delayMinutes: number;
  timing: "immediate" | "delay";
  steps: Array<
    | { action: "send_email"; templateId: "" }
    | { action: "add_note"; text: string }
  >;
};

export function templateFormValues(template: AutomationTemplate): AutomationTemplateFormValues {
  return {
    name: template.name,
    triggerType: template.triggerType,
    delayMinutes: template.delayMinutes,
    timing: template.delayMinutes > 0 ? "delay" : "immediate",
    steps: template.steps.map((step) =>
      step.action === "send_email"
        ? { action: "send_email" as const, templateId: "" as const }
        : { action: "add_note" as const, text: step.text },
    ),
  };
}

export function automationNameTaken(
  name: string,
  automations: ReadonlyArray<{ id: string; name: string }>,
  excludeId?: string,
): boolean {
  const wanted = name.trim().toLowerCase();
  return automations.some(
    (automation) =>
      automation.id !== excludeId && automation.name.trim().toLowerCase() === wanted,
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
