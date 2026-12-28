import { workWords } from "@/lib/visit-words";

export type ModuleId =
  | "core_crm"
  | "missed_call"
  | "instant_reply"
  | "nurture"
  | "appointment"
  | "no_show"
  | "stale_lead"
  | "review_request"
  | "reporting"
  | "booking_page"
  | "payment_link"
  | "extra_workflow_pack"
  | "extra_channel"
  | "extra_pipeline"
  | "automations"
  | "expenses";

export type ModuleCategory = "core" | "automation" | "communication" | "reporting";

export type NavIcon =
  | "dashboard"
  | "activity"
  | "reports"
  | "leads"
  | "contacts"
  | "companies"
  | "pipeline"
  | "tasks"
  | "followups"
  | "services"
  | "quotes"
  | "invoices"
  | "payments"
  | "projects"
  | "messages"
  | "calendar"
  | "visits"
  | "booking"
  | "reviews"
  | "workflow"
  | "store"
  | "settings";

export type ModuleRoute = {
  href: string;
  label: string;
  icon: NavIcon;
  /** The feature that owns this route. A route without one follows the module only. */
  featureId?: string;
  /** Only the business owner sees this route in the menu. */
  ownerOnly?: boolean;
};

export type ModuleFeatureKind = "route" | "public_page" | "workflow";

export type ModuleFeature = {
  id: string;
  name: string;
  description: string;
  defaultEnabled: boolean;
  kind: ModuleFeatureKind;
  /** For kind "route": the client-app href the feature owns. */
  route?: string;
  /** For kind "workflow": the n8n parent workflow id. */
  workflow?: string;
};

export type ModuleInfo = {
  id: ModuleId;
  title: string;
  body: string;
};

export type ModuleDefinition = {
  id: ModuleId;
  name: string;
  description: string;
  category: ModuleCategory;
  /** On for every new tenant unless the admin turns it off. */
  defaultEnabled: boolean;
  /** Core CRM cannot be disabled, every other module reads its contacts. */
  alwaysOn: boolean;
  routes: ModuleRoute[];
  tables: string[];
  workflows: string[];
  dependsOn: string[];
  features: ModuleFeature[];
};

export const MODULES: readonly ModuleDefinition[] = [
  {
    id: "core_crm",
    name: "Contacts, pipeline, and dashboard",
    description: "Your list of people, the board that shows where each one stands, and the dashboard shell.",
    category: "core",
    defaultEnabled: true,
    alwaysOn: true,
    routes: [
      { href: "/dashboard", label: "Dashboard", icon: "dashboard", featureId: "dashboard" },
      { href: "/activity", label: "Activity", icon: "activity", ownerOnly: true },
      { href: "/leads", label: "Leads", icon: "leads", featureId: "leads" },
      { href: "/contacts", label: "Contacts", icon: "contacts", featureId: "contacts" },
      { href: "/companies", label: "Companies", icon: "companies", featureId: "contacts" },
      { href: "/pipeline", label: "Pipeline", icon: "pipeline", featureId: "pipeline" },
      { href: "/tasks", label: "Tasks", icon: "tasks", featureId: "tasks" },
      { href: "/follow-ups", label: "Follow-ups", icon: "followups", featureId: "tasks" },
      { href: "/services", label: "Services", icon: "services", featureId: "services" },
      { href: "/quotes", label: "Quotes", icon: "quotes", featureId: "quotes" },
      { href: "/invoices", label: "Invoices", icon: "invoices", featureId: "quotes" },
      { href: "/expenses", label: "Expenses", icon: "payments", featureId: "expenses" },
      { href: "/payments", label: "Payments", icon: "payments", featureId: "quotes" },
      { href: "/refunds", label: "Refunds", icon: "payments", featureId: "quotes" },
      { href: "/payment-import", label: "Import payments", icon: "payments", featureId: "quotes" },
      { href: "/recurring", label: "Repeat invoices", icon: "invoices", featureId: "quotes" },
      { href: "/money-calendar", label: "Money calendar", icon: "payments", featureId: "quotes" },
      { href: "/coming-up", label: "Coming up", icon: "payments", featureId: "quotes" },
      { href: "/projects", label: "Projects", icon: "projects", featureId: "projects" },
      { href: "/settings/store", label: "Module store", icon: "store", ownerOnly: true },
    ],
    tables: ["contacts", "pipeline_stages", "tasks", "task_history", "services", "quotes", "projects"],
    workflows: [],
    dependsOn: [],
    features: [
      {
        id: "leads",
        name: "Leads",
        description: "The list of people who came in, and the next step for each one.",
        defaultEnabled: true,
        kind: "route",
        route: "/leads",
      },
      {
        id: "dashboard",
        name: "Dashboard",
        description: "The landing page with today's numbers and next steps.",
        defaultEnabled: true,
        kind: "route",
        route: "/dashboard",
      },
      {
        id: "contacts",
        name: "Contacts",
        description: "The list of people the business talks to.",
        defaultEnabled: true,
        kind: "route",
        route: "/contacts",
      },
      {
        id: "pipeline",
        name: "Pipeline",
        description: "The board that shows each contact's stage.",
        defaultEnabled: true,
        kind: "route",
        route: "/pipeline",
      },
      {
        id: "tasks",
        name: "Tasks",
        description: "What to do today, grouped by the day it is due, with an owner.",
        defaultEnabled: true,
        kind: "route",
        route: "/tasks",
      },
      {
        id: "services",
        name: "Services and prices",
        description: "What the business sells, what it charges and how long each job takes.",
        defaultEnabled: true,
        kind: "route",
        route: "/services",
      },
      {
        id: "quotes",
        name: "Quotes",
        description: "A price for one job, with the lines and the total.",
        defaultEnabled: true,
        kind: "route",
        route: "/quotes",
      },
      {
        id: "projects",
        name: "Projects",
        description: "Work that runs for a while, with its stage and due date.",
        defaultEnabled: true,
        kind: "route",
        route: "/projects",
      },
    ],
  },
  {
    id: "missed_call",
    name: "Missed-call text-back",
    description: "Texts back within a minute when a call to your business number is not answered.",
    category: "automation",
    defaultEnabled: true,
    alwaysOn: false,
    routes: [],
    tables: [],
    workflows: ["pr-axis-missed-call", "sub-missed-call"],
    dependsOn: ["core_crm"],
    features: [
      {
        id: "missed_call",
        name: "Missed-call text-back",
        description: "The text sent after an unanswered call.",
        defaultEnabled: true,
        kind: "workflow",
        workflow: "pr-axis-missed-call",
      },
    ],
  },
  {
    id: "instant_reply",
    name: "Instant reply",
    description: "Replies to a new inquiry by text and email within 60 seconds.",
    category: "automation",
    defaultEnabled: true,
    alwaysOn: false,
    routes: [
      { href: "/messages", label: "Messages", icon: "messages", featureId: "messages" },
      {
        href: "/inbox",
        label: "Replies",
        icon: "messages",
        featureId: "messages",
        ownerOnly: true,
      },
    ],
    tables: ["messages", "forms", "form_submissions"],
    workflows: ["pr-axis-instant-reply", "sub-instant-reply"],
    dependsOn: ["core_crm"],
    features: [
      {
        id: "messages",
        name: "Messages",
        description: "The inbox of texts and emails.",
        defaultEnabled: true,
        kind: "route",
        route: "/messages",
      },
      {
        id: "instant_auto_reply",
        name: "Instant auto-reply",
        description: "The automatic reply to a new inquiry.",
        defaultEnabled: true,
        kind: "workflow",
        workflow: "pr-axis-instant-reply",
      },
    ],
  },
  {
    id: "nurture",
    name: "Follow-up",
    description: "Follows up on day 1, day 3, and day 7, and stops the moment someone replies or books.",
    category: "automation",
    defaultEnabled: true,
    alwaysOn: false,
    routes: [],
    tables: [],
    workflows: ["pr-axis-instant-reply", "sub-nurture"],
    dependsOn: ["core_crm"],
    features: [
      {
        id: "followup_sequence",
        name: "Follow-up sequence",
        description: "The day 1, day 3, and day 7 sequence.",
        defaultEnabled: true,
        kind: "workflow",
        workflow: "pr-axis-instant-reply",
      },
    ],
  },
  {
    id: "appointment",
    name: "Booking and reminders",
    description: "Confirms a booking, then reminds the customer 24 hours and 1 hour before.",
    category: "automation",
    defaultEnabled: true,
    alwaysOn: false,
    routes: [
      { href: "/calendar", label: "Calendar", icon: "calendar", featureId: "calendar" },
      { href: "/visits", label: "Visits", icon: "visits", featureId: "calendar" },
    ],
    tables: ["appointments"],
    workflows: ["pr-axis-appointment-confirm", "sub-appointment-confirm"],
    dependsOn: ["core_crm"],
    features: [
      {
        id: "calendar",
        name: "Calendar",
        description: "The week view of appointments.",
        defaultEnabled: true,
        kind: "route",
        route: "/calendar",
      },
      {
        id: "booking_confirmation",
        name: "Booking confirmation and reminders",
        description: "Confirmation and reminder messages for a booking.",
        defaultEnabled: true,
        kind: "workflow",
        workflow: "pr-axis-appointment-confirm",
      },
    ],
  },
  {
    id: "no_show",
    name: "No-show follow-up",
    description: "Offers a rebook after a missed appointment, then checks once more after two days.",
    category: "automation",
    defaultEnabled: true,
    alwaysOn: false,
    routes: [],
    tables: [],
    workflows: ["pr-axis-no-show", "sub-no-show"],
    dependsOn: ["core_crm"],
    features: [
      {
        id: "no_show_followup",
        name: "No-show follow-up",
        description: "The rebook offer after a missed appointment.",
        defaultEnabled: true,
        kind: "workflow",
        workflow: "pr-axis-no-show",
      },
    ],
  },
  {
    id: "stale_lead",
    name: "Stale-lead alert",
    description: "Flags a lead with no activity for 7 days and suggests a follow-up message.",
    category: "automation",
    defaultEnabled: true,
    alwaysOn: false,
    routes: [],
    tables: [],
    workflows: ["pr-axis-stale-lead", "sub-stale-lead"],
    dependsOn: ["core_crm"],
    features: [
      {
        id: "stale_lead_alert",
        name: "Stale-lead alert",
        description: "The flag on a lead with no activity for 7 days.",
        defaultEnabled: true,
        kind: "workflow",
        workflow: "pr-axis-stale-lead",
      },
    ],
  },
  {
    id: "review_request",
    name: "Review request",
    description: "Sends your Google review link after a job is done, with retries on day 1 and day 3.",
    category: "automation",
    defaultEnabled: true,
    alwaysOn: false,
    routes: [{ href: "/reviews", label: "Reviews", icon: "reviews", featureId: "reviews" }],
    tables: ["messages"],
    workflows: ["pr-axis-review-request", "sub-review-request"],
    dependsOn: ["core_crm"],
    features: [
      {
        id: "reviews",
        name: "Reviews",
        description: "The list of review requests and their status.",
        defaultEnabled: true,
        kind: "route",
        route: "/reviews",
      },
      {
        id: "review_send",
        name: "Review request send",
        description: "The message that asks for a Google review after a job.",
        defaultEnabled: true,
        kind: "workflow",
        workflow: "pr-axis-review-request",
      },
    ],
  },
  {
    id: "automations",
    name: "Automations",
    description: "Your own automations: send a saved template email or add a note when a lead, booking or won deal happens.",
    category: "automation",
    defaultEnabled: true,
    alwaysOn: false,
    routes: [{ href: "/automations", label: "Automations", icon: "workflow", featureId: "automations" }],
    tables: ["automations", "automation_runs", "email_templates"],
    workflows: [],
    dependsOn: ["core_crm"],
    features: [
      {
        id: "automations",
        name: "Automations",
        description: "The Automations page and the in-app automation runner.",
        defaultEnabled: true,
        kind: "route",
        route: "/automations",
      },
    ],
  },
  {
    id: "reporting",
    name: "Reporting",
    description: "Dashboard numbers, the Reports page and the weekly email summary.",
    category: "reporting",
    defaultEnabled: true,
    alwaysOn: false,
    routes: [{ href: "/reports", label: "Reports", icon: "reports" }],
    tables: ["contacts", "messages", "appointments", "workflow_runs"],
    workflows: [],
    dependsOn: ["core_crm"],
    features: [
      {
        id: "dashboard_numbers",
        name: "Dashboard numbers",
        description: "The counts on the dashboard.",
        defaultEnabled: true,
        kind: "workflow",
      },
      {
        id: "weekly_summary",
        name: "Weekly summary email",
        description: "The weekly email summary.",
        defaultEnabled: true,
        kind: "workflow",
      },
    ],
  },
  {
    id: "booking_page",
    name: "Booking page",
    description: "A public page where a customer picks a time and books themselves.",
    category: "core",
    defaultEnabled: true,
    alwaysOn: false,
    routes: [
      { href: "/booking", label: "Booking and Appointments", icon: "booking" },
    ],
    tables: ["appointments", "contacts"],
    workflows: ["pr-axis-appointment-confirm"],
    dependsOn: ["core_crm"],
    features: [
      {
        id: "booking_form",
        name: "Booking form",
        description: "The public page where a customer books a time.",
        defaultEnabled: true,
        kind: "public_page",
        route: "/booking/[slug]",
      },
    ],
  },
  {
    id: "payment_link",
    name: "Payment links",
    description: "Generates a Stripe payment link for a quote or invoice on the client's own account.",
    category: "core",
    defaultEnabled: false,
    alwaysOn: false,
    routes: [],
    tables: [],
    workflows: [],
    dependsOn: ["core_crm"],
    features: [
      {
        id: "payment_link_generation",
        name: "Payment link generation",
        description: "The Stripe payment link created for a quote or invoice.",
        defaultEnabled: false,
        kind: "workflow",
      },
    ],
  },
  {
    id: "extra_workflow_pack",
    name: "Extra workflow pack",
    description: "Three additional automations configured for this tenant.",
    category: "automation",
    defaultEnabled: false,
    alwaysOn: false,
    routes: [],
    tables: [],
    workflows: [],
    dependsOn: ["core_crm"],
    features: [],
  },
  {
    id: "extra_channel",
    name: "Additional messaging channel",
    description: "Adds WhatsApp or Messenger to instant replies and follow-ups.",
    category: "communication",
    defaultEnabled: false,
    alwaysOn: false,
    routes: [],
    tables: [],
    workflows: [],
    dependsOn: ["core_crm"],
    features: [],
  },
  {
    id: "extra_pipeline",
    name: "Additional pipelines",
    description:
      "Up to five more boards, each with its own stages, up to six in all. Contacts and history stay shared.",
    category: "core",
    defaultEnabled: false,
    alwaysOn: false,
    routes: [],
    tables: ["pipeline_stages", "pipelines", "opportunities"],
    workflows: [],
    dependsOn: ["core_crm"],
    features: [],
  },
  {
    id: "expenses",
    name: "Expenses",
    description:
      "What the business paid out, so every job shows what it really earned, with a receipt on each row.",
    category: "core",
    defaultEnabled: false,
    alwaysOn: false,
    routes: [{ href: "/expenses", label: "Expenses", icon: "payments", featureId: "expenses" }],
    tables: ["expenses"],
    workflows: [],
    dependsOn: ["core_crm"],
    features: [
      {
        id: "expenses",
        name: "Expenses",
        description: "The list of money paid out, with its month totals and receipts.",
        defaultEnabled: true,
        kind: "route",
        route: "/expenses",
      },
    ],
  },
] as const;

export type ModuleStoreBenefit = {
  /** Plain words on what this module adds to the business. */
  does: string;
  /** Plain words on what the owner gets with it. */
  gets: string;
};

/** Store card copy for the modules that can be bought once. */
export const MODULE_STORE_BENEFITS: Record<string, ModuleStoreBenefit> = {
  core_crm: {
    does: "Keeps leads, contacts, quotes and jobs in one place, with a pipeline and tasks.",
    gets: "Leads, quotes, contacts, pipeline, tasks and the dashboard.",
  },
  payment_link: {
    does: "Lets a customer pay a quote or invoice online from a link.",
    gets: "A pay online link for quotes and invoices.",
  },
  extra_workflow_pack: {
    does: "Lets three more automations run for this business.",
    gets: "Three extra automations on this account.",
  },
  extra_channel: {
    does: "Lets instant replies and follow-ups reach customers on WhatsApp or Messenger too.",
    gets: "One more messaging channel alongside text and email.",
  },
  extra_pipeline: {
    does: "Lets different kinds of work move through their own pipeline boards.",
    gets: "Up to five more boards, six in total. Contacts and history stay shared.",
  },
  automations: {
    does: "Runs a saved email or adds a note when a lead, booking or won deal happens.",
    gets: "Your own automations for follow-ups and handoffs.",
  },
};

export function moduleStoreBenefit(code: string): ModuleStoreBenefit | null {
  return MODULE_STORE_BENEFITS[code] ?? null;
}

export const MODULE_IDS = MODULES.map((module) => module.id);

/** Registry order, unique. The admin UI renders one section per entry here. */
export const MODULE_CATEGORIES: ModuleCategory[] = MODULES.reduce<ModuleCategory[]>(
  (categories, module) => {
    if (!categories.includes(module.category)) categories.push(module.category);
    return categories;
  },
  [],
);

const NAV_ORDER: NavIcon[] = [
  "dashboard",
  "activity",
  "reports",
  "leads",
  "contacts",
  "companies",
  "pipeline",
  "tasks",
  "followups",
  "services",
  "quotes",
  "invoices",
  "payments",
  "projects",
  "messages",
  "calendar",
  "visits",
  "booking",
  "reviews",
  "workflow",
  "store",
  "settings",
];

const SETTINGS_ROUTE: ModuleRoute = { href: "/settings", label: "Settings", icon: "settings" };

export function getModule(id: string): ModuleDefinition | undefined {
  return MODULES.find((module) => module.id === id);
}

export function getModuleFeature(
  moduleId: string,
  featureId: string,
): ModuleFeature | undefined {
  return getModule(moduleId)?.features.find((feature) => feature.id === featureId);
}

/** The dashboard is the client's landing page and is never switchable. */
export function featureIsAlwaysOn(moduleId: string, featureId: string): boolean {
  return moduleId === "core_crm" && featureId === "dashboard";
}

export function featureKey(moduleId: string, featureId: string): string {
  return `${moduleId}:${featureId}`;
}

/** Modules a new tenant gets, default-on entries only. */
export function defaultModuleIds(): ModuleId[] {
  return MODULES.filter((module) => module.defaultEnabled).map((module) => module.id);
}

/**
 * The module set a plan applies. The specs name a per-plan default but never
 * list one, so both plans use the registry default plus the always-on modules.
 */
export function planModuleIds(): ModuleId[] {
  return [
    ...new Set([
      ...MODULES.filter((module) => module.alwaysOn).map((module) => module.id),
      ...defaultModuleIds(),
    ]),
  ];
}

/**
 * Navigation for one tenant. Only enabled modules contribute routes, and a
 * route whose feature is off is left out. Settings is always present and is
 * never a module. Passing no feature keys keeps the module-only behaviour.
 */
export function buildNav(
  enabledModuleIds: readonly string[],
  enabledFeatureKeys?: readonly string[],
  workWord?: unknown,
): ModuleRoute[] {
  const enabled = new Set(enabledModuleIds);
  const features = enabledFeatureKeys ? new Set(enabledFeatureKeys) : null;
  const routes = MODULES.filter((module) => enabled.has(module.id)).flatMap((module) =>
    module.routes.filter(
      (route) =>
        !features ||
        !route.featureId ||
        features.has(featureKey(module.id, route.featureId)),
    ),
  );

  const seen = new Set<string>();
  const unique = routes.filter((route) => {
    if (seen.has(route.href)) return false;
    seen.add(route.href);
    return true;
  });

  const named = unique.map((route) =>
    route.href === "/visits" ? { ...route, label: workWords(workWord).many } : route,
  );

  return [...named, SETTINGS_ROUTE].sort(
    (a, b) => NAV_ORDER.indexOf(a.icon) - NAV_ORDER.indexOf(b.icon),
  );
}

/** True when a route path belongs to a module or feature that is off for this tenant. */
export function routeIsDisabled(
  pathname: string,
  enabledModuleIds: readonly string[],
  enabledFeatureKeys?: readonly string[],
): boolean {
  if (pathname.startsWith("/settings")) return false;
  const enabled = new Set(enabledModuleIds);
  const features = enabledFeatureKeys ? new Set(enabledFeatureKeys) : null;
  const owner = MODULES.find((module) =>
    module.routes.some(
      (route) => pathname === route.href || pathname.startsWith(`${route.href}/`),
    ),
  );
  if (!owner) return false;
  if (!enabled.has(owner.id)) return true;

  const route = owner.routes.find(
    (candidate) => pathname === candidate.href || pathname.startsWith(`${candidate.href}/`),
  );
  if (route?.featureId && features) {
    return !features.has(featureKey(owner.id, route.featureId));
  }
  return false;
}
