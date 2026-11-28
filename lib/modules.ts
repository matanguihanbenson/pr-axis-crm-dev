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
  | "extra_pipeline";

export type ModuleCategory = "core" | "automation" | "communication" | "reporting";

export type NavIcon =
  | "dashboard"
  | "contacts"
  | "pipeline"
  | "messages"
  | "calendar"
  | "reviews"
  | "settings";

export type ModuleRoute = {
  href: string;
  label: string;
  icon: NavIcon;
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
      { href: "/dashboard", label: "Dashboard", icon: "dashboard" },
      { href: "/contacts", label: "Contacts", icon: "contacts" },
      { href: "/pipeline", label: "Pipeline", icon: "pipeline" },
    ],
    tables: ["contacts", "pipeline_stages"],
    workflows: [],
    dependsOn: [],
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
  },
  {
    id: "instant_reply",
    name: "Instant reply",
    description: "Replies to a new inquiry by text and email within 60 seconds.",
    category: "automation",
    defaultEnabled: true,
    alwaysOn: false,
    routes: [{ href: "/messages", label: "Messages", icon: "messages" }],
    tables: ["messages", "forms", "form_submissions"],
    workflows: ["pr-axis-instant-reply", "sub-instant-reply"],
    dependsOn: ["core_crm"],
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
    dependsOn: ["core_crm", "instant_reply"],
  },
  {
    id: "appointment",
    name: "Booking and reminders",
    description: "Confirms a booking, then reminds the customer 24 hours and 1 hour before.",
    category: "automation",
    defaultEnabled: true,
    alwaysOn: false,
    routes: [{ href: "/calendar", label: "Calendar", icon: "calendar" }],
    tables: ["appointments"],
    workflows: ["pr-axis-appointment-confirm", "sub-appointment-confirm"],
    dependsOn: ["core_crm"],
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
    dependsOn: ["core_crm", "appointment"],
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
  },
  {
    id: "review_request",
    name: "Review request",
    description: "Sends your Google review link after a job is done, with retries on day 1 and day 3.",
    category: "automation",
    defaultEnabled: true,
    alwaysOn: false,
    routes: [{ href: "/reviews", label: "Reviews", icon: "reviews" }],
    tables: ["messages"],
    workflows: ["pr-axis-review-request", "sub-review-request"],
    dependsOn: ["core_crm"],
  },
  {
    id: "reporting",
    name: "Reporting",
    description: "Dashboard numbers and the weekly email summary.",
    category: "reporting",
    defaultEnabled: true,
    alwaysOn: false,
    routes: [],
    tables: ["contacts", "messages", "appointments", "workflow_runs"],
    workflows: [],
    dependsOn: ["core_crm"],
  },
  {
    id: "booking_page",
    name: "Booking page",
    description: "A public page where a customer picks a time and books themselves.",
    category: "core",
    defaultEnabled: true,
    alwaysOn: false,
    routes: [],
    tables: ["appointments", "contacts"],
    workflows: ["pr-axis-appointment-confirm"],
    dependsOn: ["core_crm", "appointment"],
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
    dependsOn: ["instant_reply"],
  },
  {
    id: "extra_pipeline",
    name: "Second pipeline",
    description: "A second board with its own stages, sharing the same contacts and history.",
    category: "core",
    defaultEnabled: false,
    alwaysOn: false,
    routes: [],
    tables: ["pipeline_stages"],
    workflows: [],
    dependsOn: ["core_crm"],
  },
] as const;

export const MODULE_IDS = MODULES.map((module) => module.id);

const NAV_ORDER: NavIcon[] = [
  "dashboard",
  "contacts",
  "pipeline",
  "messages",
  "calendar",
  "reviews",
  "settings",
];

const SETTINGS_ROUTE: ModuleRoute = { href: "/settings", label: "Settings", icon: "settings" };

export function getModule(id: string): ModuleDefinition | undefined {
  return MODULES.find((module) => module.id === id);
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
 * disabled module's pages are not reachable. Settings is always present and is
 * never a module.
 */
export function buildNav(enabledModuleIds: readonly string[]): ModuleRoute[] {
  const enabled = new Set(enabledModuleIds);
  const routes = MODULES.filter((module) => enabled.has(module.id)).flatMap(
    (module) => module.routes,
  );

  const seen = new Set<string>();
  const unique = routes.filter((route) => {
    if (seen.has(route.href)) return false;
    seen.add(route.href);
    return true;
  });

  return [...unique, SETTINGS_ROUTE].sort(
    (a, b) => NAV_ORDER.indexOf(a.icon) - NAV_ORDER.indexOf(b.icon),
  );
}

/** True when a route path belongs to a module that is off for this tenant. */
export function routeIsDisabled(pathname: string, enabledModuleIds: readonly string[]): boolean {
  if (pathname.startsWith("/settings")) return false;
  const enabled = new Set(enabledModuleIds);
  const owner = MODULES.find((module) =>
    module.routes.some(
      (route) => pathname === route.href || pathname.startsWith(`${route.href}/`),
    ),
  );
  if (!owner) return false;
  return !enabled.has(owner.id);
}
