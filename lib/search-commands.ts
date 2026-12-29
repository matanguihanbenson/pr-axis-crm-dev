export type SearchPaletteItem = {
  id: string;
  label: string;
  detail?: string;
  href: string;
  keywords: readonly string[];
};

export type SearchRouteChoice = {
  href: string;
  label: string;
};

export type SearchActionOptions = {
  routes: readonly SearchRouteChoice[];
  canWrite: boolean;
  canWriteContacts: boolean;
};

type PageDefinition = {
  href: string;
  /** The nav route that must exist for this page to be offered. */
  route?: string;
  label: string;
  keywords: readonly string[];
  /** A money page is offered only to a reader who may see money. */
  money?: boolean;
};

type ActionCapability = "settings.write" | "contacts.write";

type ActionDefinition = {
  id: string;
  label: string;
  detail?: string;
  href: string;
  route: string;
  capability: ActionCapability;
  keywords: readonly string[];
};

const PAGE_DEFINITIONS: readonly PageDefinition[] = [
  {
    href: "/dashboard",
    label: "Dashboard",
    keywords: ["home overview today summary start dashboard"],
  },
  {
    href: "/contacts",
    label: "Contacts",
    keywords: ["people customers clients persons contacts"],
  },
  {
    href: "/companies",
    label: "Companies",
    keywords: ["businesses organizations accounts companies"],
  },
  {
    href: "/pipeline",
    label: "Pipeline",
    keywords: ["deals board opportunities sales stages pipeline"],
  },
  {
    href: "/visits",
    label: "Visits",
    keywords: ["appointments bookings jobs schedule calendar visits"],
  },
  {
    href: "/invoices",
    label: "Invoices",
    keywords: ["billing bills payments owed invoices"],
  },
  {
    href: "/payments",
    label: "Payments",
    keywords: ["payments paid received money income transactions"],
    money: true,
  },
  {
    href: "/refunds",
    label: "Refunds",
    keywords: ["refunds refunded money back returned"],
    money: true,
  },
  {
    href: "/money-calendar",
    label: "Money calendar",
    keywords: ["money calendar cash flow daily income spending"],
    money: true,
  },
  {
    href: "/coming-up",
    label: "Coming up",
    keywords: ["coming up expected in going out next 30 days money"],
    money: true,
  },
  {
    href: "/reports?view=owed",
    route: "/reports",
    label: "Owed to you",
    keywords: ["owed to you unpaid late overdue money receivables"],
    money: true,
  },
  {
    href: "/quotes",
    label: "Quotes",
    keywords: ["estimates proposals prices quotes"],
  },
  {
    href: "/services",
    label: "Services",
    keywords: ["work prices catalog offerings services"],
  },
  {
    href: "/automations",
    label: "Automations",
    keywords: ["workflows rules templates automations"],
  },
  {
    href: "/reports",
    label: "Reports",
    keywords: ["analytics stats numbers money revenue reports"],
  },
  {
    href: "/settings",
    label: "Settings",
    keywords: ["preferences account business profile users modules settings"],
  },
];

const ACTION_DEFINITIONS: readonly ActionDefinition[] = [
  {
    id: "add-contact",
    label: "Add contact",
    href: "/contacts?new=1",
    route: "/contacts",
    capability: "contacts.write",
    keywords: ["new person customer client people create add contact"],
  },
  {
    id: "add-invoice",
    label: "Add invoice",
    detail: "From an accepted quote",
    href: "/quotes?status=accepted",
    route: "/quotes",
    capability: "settings.write",
    keywords: ["new bill billing charge accepted quote create add invoice"],
  },
  {
    id: "new-automation",
    label: "New automation",
    href: "/automations?new=1",
    route: "/automations",
    capability: "settings.write",
    keywords: ["create rule workflow template trigger step automation"],
  },
  {
    id: "add-deal",
    label: "Add deal",
    href: "/pipeline?new=1",
    route: "/pipeline",
    capability: "contacts.write",
    keywords: ["new opportunity card pipeline sales stage create add deal"],
  },
  {
    id: "add-company",
    label: "Add company",
    href: "/companies?new=1",
    route: "/companies",
    capability: "contacts.write",
    keywords: ["new business organization account customer create add company"],
  },
  {
    id: "add-lead",
    label: "Add lead",
    href: "/leads?new=1",
    route: "/leads",
    capability: "contacts.write",
    keywords: ["new inquiry lead intake capture create add"],
  },
  {
    id: "add-booking",
    label: "Add booking",
    href: "/calendar?new=1",
    route: "/calendar",
    capability: "contacts.write",
    keywords: ["new appointment visit calendar schedule book create add booking"],
  },
  {
    id: "new-quote",
    label: "New quote",
    href: "/quotes/new",
    route: "/quotes",
    capability: "settings.write",
    keywords: ["create estimate proposal price quote new add"],
  },
  {
    id: "invite-member",
    label: "Invite member",
    href: "/settings/users?invite=1",
    route: "/settings",
    capability: "settings.write",
    keywords: ["teammate user staff account invite member new"],
  },
];

export function searchPageCommands(
  routes: readonly SearchRouteChoice[],
  options: { showMoney?: boolean } = {},
): SearchPaletteItem[] {
  const showMoney = options.showMoney ?? true;
  const byHref = new Map(routes.map((route) => [route.href, route]));
  return PAGE_DEFINITIONS.flatMap((definition) => {
    if (definition.money && !showMoney) return [];
    const routeHref = definition.route ?? definition.href;
    const route = byHref.get(routeHref);
    if (!route) return [];
    const keepRouteLabel = routeHref === definition.href;
    return [
      {
        id: `page:${definition.href}`,
        label: keepRouteLabel ? route.label || definition.label : definition.label,
        href: definition.href,
        keywords: definition.keywords,
      },
    ];
  });
}

export function searchActionCommands(options: SearchActionOptions): SearchPaletteItem[] {
  const routes = new Set(options.routes.map((route) => route.href));
  return ACTION_DEFINITIONS.flatMap((definition) => {
    if (!routes.has(definition.route)) return [];
    const allowed =
      definition.capability === "settings.write"
        ? options.canWrite
        : options.canWriteContacts;
    if (!allowed) return [];
    return [
      {
        id: `action:${definition.id}`,
        label: definition.label,
        detail: definition.detail,
        href: definition.href,
        keywords: definition.keywords,
      },
    ];
  });
}

function normalizeText(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function haystack(item: SearchPaletteItem): string {
  return normalizeText([item.label, item.detail ?? "", ...item.keywords].join(" "));
}

export function filterSearchCommands(
  items: readonly SearchPaletteItem[],
  rawQuery: string,
): SearchPaletteItem[] {
  const query = normalizeText(rawQuery);
  if (!query) return [...items];
  const tokens = query.split(" ");
  return items.filter((item) => {
    const text = haystack(item);
    return tokens.every((token) => text.includes(token));
  });
}

export function clampSearchIndex(index: number, count: number): number {
  if (count <= 0) return -1;
  if (!Number.isFinite(index)) return 0;
  return Math.min(Math.max(Math.trunc(index), 0), count - 1);
}

export type SearchPaletteKeyResult =
  | { type: "move"; index: number }
  | { type: "run"; index: number }
  | { type: "close" }
  | { type: "ignore" };

export function searchPaletteKey(
  key: string,
  index: number,
  count: number,
): SearchPaletteKeyResult {
  if (key === "Escape") return { type: "close" };
  if (count <= 0) return { type: "ignore" };
  const current = clampSearchIndex(index, count);
  if (key === "ArrowDown") {
    return { type: "move", index: (current + 1) % count };
  }
  if (key === "ArrowUp") {
    return { type: "move", index: (current - 1 + count) % count };
  }
  if (key === "Enter") {
    return { type: "run", index: current };
  }
  return { type: "ignore" };
}
