/**
 * Ready-made task lists for a new or empty project. Titles and due order live
 * here, so a template needs no database row or migration.
 */

export const PROJECT_TEMPLATE_IDS = ["none", "website", "social_media", "maintenance"] as const;

export type ProjectTemplateId = (typeof PROJECT_TEMPLATE_IDS)[number];
export type ProjectTemplateKey = Exclude<ProjectTemplateId, "none">;

export type ProjectTemplate = {
  id: ProjectTemplateKey;
  name: string;
  /** The action on an empty project task list. */
  actionLabel: string;
  confirmTitle: string;
  /** Each step is due this many days after the project start or today. */
  steps: ReadonlyArray<{ title: string; day: number }>;
};

export const PROJECT_TEMPLATES: readonly ProjectTemplate[] = [
  {
    id: "website",
    name: "Website project",
    actionLabel: "Add the steps for a website project",
    confirmTitle: "Add the steps for a website project?",
    steps: [
      { title: "Brief", day: 0 },
      { title: "Deposit invoice", day: 2 },
      { title: "Design", day: 5 },
      { title: "Build", day: 12 },
      { title: "Content", day: 16 },
      { title: "Review", day: 19 },
      { title: "Launch", day: 22 },
      { title: "Handover", day: 26 },
    ],
  },
  {
    id: "social_media",
    name: "Social media month",
    actionLabel: "Add the steps for a social media month",
    confirmTitle: "Add the steps for a social media month?",
    steps: [
      { title: "Content plan", day: 0 },
      { title: "Shoot or assets", day: 3 },
      { title: "Schedule", day: 7 },
      { title: "Publish", day: 14 },
      { title: "Report", day: 28 },
    ],
  },
  {
    id: "maintenance",
    name: "Maintenance retainer",
    actionLabel: "Add the steps for a maintenance retainer",
    confirmTitle: "Add the steps for a maintenance retainer?",
    steps: [
      { title: "Monthly check", day: 0 },
      { title: "Updates", day: 7 },
      { title: "Backup", day: 14 },
      { title: "Report", day: 28 },
    ],
  },
];

export const PROJECT_TEMPLATE_COPY = {
  label: "Start from a template",
  noTemplate: "No template",
  hint: "Adds the steps as tasks, each due after the one before.",
  selectedHint: (template: ProjectTemplate): string =>
    `Adds ${template.steps.length} tasks, each due after the one before: ${template.steps
      .map((step) => step.title)
      .join(", ")}.`,
  confirmLabel: "Add steps",
  confirmDescription: (template: ProjectTemplate): string =>
    `This adds ${template.steps.length} tasks to this project: ${template.steps
      .map((step) => step.title)
      .join(", ")}. Each task is due after the one before.`,
  partial: "The project was made without its steps.",
  retry: "Add the steps again",
  retryFailed: "The steps were not added. Try again.",
  alreadyHasTasks: "This project already has tasks, so the steps were not added.",
  notFound: "That project is not in this business.",
  chooseTemplate: "Choose a template to add.",
  addedTitle: "Tasks added",
  addedMessage: (count: number): string => `${count} ${count === 1 ? "task" : "tasks"} added.`,
} as const;

export const PROJECT_TEMPLATE_OPTIONS = [
  { value: "none", label: PROJECT_TEMPLATE_COPY.noTemplate },
  ...PROJECT_TEMPLATES.map((template) => ({ value: template.id, label: template.name })),
];

export function getProjectTemplate(value: unknown): ProjectTemplate | null {
  if (typeof value !== "string" || value === "none") return null;
  return PROJECT_TEMPLATES.find((template) => template.id === value) ?? null;
}

export function isProjectTemplateId(value: unknown): value is ProjectTemplateId {
  return typeof value === "string" && (PROJECT_TEMPLATE_IDS as readonly string[]).includes(value);
}

function addDays(date: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return date;
  const at = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + days));
  return at.toISOString().slice(0, 10);
}

/**
 * The tasks for one template, in order, with each due day after the one before.
 * No template or an unknown id returns an empty list.
 */
export function buildProjectTemplateTasks(
  templateId: ProjectTemplateId | string | null | undefined,
  startDate: string,
): Array<{ title: string; dueDate: string }> {
  const template = getProjectTemplate(templateId);
  if (!template) return [];
  let previous = startDate;
  return template.steps.map((step) => {
    const dueDate = addDays(startDate, step.day);
    previous = dueDate > previous ? dueDate : addDays(previous, 1);
    return { title: step.title, dueDate: previous };
  });
}
