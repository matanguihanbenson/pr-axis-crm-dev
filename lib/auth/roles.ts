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
