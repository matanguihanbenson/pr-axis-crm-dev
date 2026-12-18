import { z } from "zod";
import type { PlanFeatureKey } from "@/lib/limits";

/**
 * Shared automation rules for the Automations page, the server actions and the
 * runner. A step is one action: send a saved template email, or add a note to
 * the record that triggered the automation.
 */

export const AUTOMATION_TRIGGER_DEFINITIONS = [
  {
    value: "new_lead",
    label: "New lead or contact",
    description: "Runs when a new inquiry or contact is created.",
    planFeature: "automations",
    needsStage: false,
  },
  {
    value: "quote_accepted",
    label: "Quote accepted",
    description: "Runs when a client accepts a quote on its link or an owner marks it accepted.",
    planFeature: "automations",
    needsStage: false,
  },
  {
    value: "invoice_paid",
    label: "Invoice paid",
    description: "Runs when an invoice becomes fully paid.",
    planFeature: "automations",
    needsStage: false,
  },
  {
    value: "booking_created",
    label: "Booking confirmed",
    description: "Runs when a client books a visit through the booking link.",
    planFeature: "automations",
    needsStage: false,
  },
  {
    value: "visit_coming_up",
    label: "Visit coming up",
    description: "Runs before a booked visit starts, at the number of hours you choose.",
    planFeature: "automations",
    needsStage: false,
  },
  {
    value: "deal_won",
    label: "Deal marked won",
    description: "Runs when a deal is marked won.",
    planFeature: "automations",
    needsStage: false,
  },
  {
    value: "deal_stage_changed",
    label: "Deal stage changed",
    description: "Runs when a deal moves to the stage you choose.",
    planFeature: "automations",
    needsStage: true,
  },
] as const;

export type AutomationTrigger = (typeof AUTOMATION_TRIGGER_DEFINITIONS)[number]["value"];

export const AUTOMATION_TRIGGER_TYPES = AUTOMATION_TRIGGER_DEFINITIONS.map(
  (definition) => definition.value,
);

export const AUTOMATION_TRIGGER_OPTIONS: Array<{
  value: AutomationTrigger;
  label: string;
  description: string;
  needsStage: boolean;
}> = AUTOMATION_TRIGGER_DEFINITIONS.map((definition) => ({
  value: definition.value,
  label: definition.label,
  description: definition.description,
  needsStage: definition.needsStage,
}));

export const AUTOMATION_MAX_DELAY_MINUTES = 43200;
export const AUTOMATION_DEFAULT_VISIT_HOURS = 24;
export const AUTOMATION_MAX_VISIT_HOURS = 720;
export const AUTOMATION_MAX_STEPS = 20;
export const AUTOMATION_NOTE_MAX = 1000;

export const AUTOMATION_SKIP_COPY = {
  visitGone: "The visit is no longer available.",
  visitTest: "Test bookings do not send visit reminders.",
  visitCancelled: "The visit was cancelled.",
  visitNotBooked: "The visit is no longer booked.",
  visitNoStart: "The visit has no start time.",
  visitPast: "The visit has already started.",
  visitSoon: "The visit starts too soon for this reminder.",
  mailNotSetUp: "The business has no mail sending set up.",
} as const;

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
  visitHoursRequired: "Enter the number of hours before the visit.",
  visitHoursTooMany: "Keep the hours before the visit to 720 hours or fewer.",
  notAdmin: "You do not have permission to change automations.",
  duplicateName: "You already have an automation with that name. Choose a new name.",
  stageRequired: "Pick a stage for this trigger.",
  stageNotFound: "Choose a stage that exists for this business.",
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
  triggerType: z.enum(
    AUTOMATION_TRIGGER_TYPES as [AutomationTrigger, ...AutomationTrigger[]],
  ),
  triggerStageId: z
    .string()
    .trim()
    .uuid(AUTOMATION_FORM.stageRequired)
    .nullable()
    .optional(),
  delayMinutes: z
    .number()
    .int()
    .min(0, AUTOMATION_FORM.delayRequired)
    .max(AUTOMATION_MAX_DELAY_MINUTES, "The delay can be at most 30 days."),
  visitHoursBefore: z
    .number({ error: AUTOMATION_FORM.visitHoursRequired })
    .int(AUTOMATION_FORM.visitHoursRequired)
    .min(1, AUTOMATION_FORM.visitHoursRequired)
    .max(AUTOMATION_MAX_VISIT_HOURS, AUTOMATION_FORM.visitHoursTooMany)
    .default(AUTOMATION_DEFAULT_VISIT_HOURS),
  steps: z
    .array(automationStepSchema)
    .min(1, AUTOMATION_FORM.stepsRequired)
    .max(AUTOMATION_MAX_STEPS, `Keep the automation to ${AUTOMATION_MAX_STEPS} steps or fewer.`),
}).superRefine((value, ctx) => {
  if (triggerNeedsStage(value.triggerType) && !value.triggerStageId) {
    ctx.addIssue({
      code: "custom",
      path: ["triggerStageId"],
      message: AUTOMATION_FORM.stageRequired,
    });
  }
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

export function triggerDefinition(trigger: AutomationTrigger) {
  return AUTOMATION_TRIGGER_DEFINITIONS.find((definition) => definition.value === trigger) ?? null;
}

export function triggerLabel(trigger: AutomationTrigger): string {
  return triggerDefinition(trigger)?.label ?? "Automation";
}

export function triggerNeedsStage(trigger: AutomationTrigger): boolean {
  return Boolean(triggerDefinition(trigger)?.needsStage);
}

export function triggerConditionLabel(
  trigger: AutomationTrigger,
  triggerStageId: string | null | undefined,
  stageNames: Record<string, string> = {},
): string {
  if (trigger === "deal_stage_changed") {
    const stageName = triggerStageId ? stageNames[triggerStageId] : undefined;
    return stageName ? `${triggerLabel(trigger)} to ${stageName}` : triggerLabel(trigger);
  }
  return triggerLabel(trigger);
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

export const AUTOMATION_TRIGGER_PLAN_FEATURE = Object.fromEntries(
  AUTOMATION_TRIGGER_DEFINITIONS.map((definition) => [definition.value, definition.planFeature]),
) as Record<AutomationTrigger, PlanFeatureKey>;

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

export function visitReminderTimingLabel(hours: number): string {
  const safe =
    Number.isFinite(hours) && hours >= 1
      ? Math.trunc(hours)
      : AUTOMATION_DEFAULT_VISIT_HOURS;
  return `${safe} ${safe === 1 ? "hour" : "hours"} before the visit`;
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
  automation: {
    triggerType: AutomationTrigger;
    triggerStageId?: string | null;
    delayMinutes: number;
    visitHoursBefore?: number;
    steps: AutomationStep[];
  },
  templateNames: Record<string, string>,
  stageNames: Record<string, string> = {},
): string {
  const timing =
    automation.triggerType === "visit_coming_up"
      ? `, ${visitReminderTimingLabel(
          automation.visitHoursBefore ?? AUTOMATION_DEFAULT_VISIT_HOURS,
        )}`
      : automation.delayMinutes > 0
        ? `, ${timingLabel(automation.delayMinutes).toLowerCase()}`
        : "";
  return `${triggerConditionLabel(automation.triggerType, automation.triggerStageId, stageNames)}${timing}: ${stepSummary(automation.steps, templateNames)}`;
}
