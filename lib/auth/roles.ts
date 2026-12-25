import type { Role } from "@/lib/db/types";

export type Capability =
  | "contacts.write"
  | "messages.send"
  | "settings.write"
  | "modules.manage"
  | "data.export"
  | "admin.access"
  | "tenant.impersonate";

const CAPABILITIES: Record<Role, readonly Capability[]> = {
  client_admin: [
    "contacts.write",
    "messages.send",
    "settings.write",
    "data.export",
  ],
  client_user: ["contacts.write", "messages.send"],
  praxis_admin: [
    "admin.access",
    "modules.manage",
    "tenant.impersonate",
    "settings.write",
  ],
};

/** The only place that decides what a role may do. */
export function can(role: Role, capability: Capability): boolean {
  return CAPABILITIES[role].includes(capability);
}

export function isClientRole(role: Role): boolean {
  return role === "client_admin" || role === "client_user";
}

/**
 * Who may read an amount. The client app shows money to both client roles, the
 * same as the invoice, quote and project lists; no other role reaches it.
 */
export function canSeeMoney(role: Role): boolean {
  return isClientRole(role);
}

export function roleLabel(role: Role): string {
  if (role === "client_admin") return "Owner";
  if (role === "client_user") return "Staff";
  return "pr-axis admin";
}

const CAPABILITY_WORDS: Record<Capability, string> = {
  "contacts.write": "add and edit contacts",
  "messages.send": "send messages",
  "settings.write": "change settings",
  "modules.manage": "manage modules",
  "data.export": "export data",
  "admin.access": "use the admin area",
  "tenant.impersonate": "sign in as a business",
};

function joinWords(words: string[], joiner = "and"): string {
  if (words.length <= 1) return words[0] ?? "";
  if (words.length === 2) return `${words[0]} ${joiner} ${words[1]}`;
  return `${words.slice(0, -1).join(", ")} ${joiner} ${words[words.length - 1]}`;
}

export type ClientRole = "client_admin" | "client_user";

export type ClientRoleSummary = {
  role: ClientRole;
  label: string;
  line: string;
  moneyLine: string | null;
};

/**
 * Open decision D-553: whether Staff may see money amounts is not decided yet.
 * `canSeeMoney` keeps its current behaviour so other screens do not change;
 * the Team screen prints this line for Staff instead of claiming access either
 * way. Point this back at D-553 when the owner decides.
 */
export const STAFF_MONEY_OPEN_LINE =
  "The amount is hidden for staff roles until the owner decides.";

/** The short role lines on the Team screen, derived from CAPABILITIES above. */
export function roleSummary(role: ClientRole): ClientRoleSummary {
  const canDo = CAPABILITIES[role].map((capability) => CAPABILITY_WORDS[capability]);
  if (role === "client_admin") {
    return {
      role,
      label: roleLabel(role),
      line: `Sees every person, workload and money totals. Can ${joinWords(canDo)}. Can manage the team.`,
      moneyLine: null,
    };
  }
  const cannotDo = CAPABILITIES.client_admin
    .filter((capability) => !can(role, capability))
    .map((capability) => CAPABILITY_WORDS[capability]);
  return {
    role,
    label: roleLabel(role),
    line: `Sees only their own row and workload. Can ${joinWords(canDo)}. Cannot ${joinWords(cannotDo, "or")}.`,
    moneyLine: STAFF_MONEY_OPEN_LINE,
  };
}

export function clientRoleSummaries(): ClientRoleSummary[] {
  return [roleSummary("client_admin"), roleSummary("client_user")];
}
