/** The Settings tabs, in the order the page shows them. */
export const SETTINGS_TABS = [
  { id: "business", label: "Business" },
  { id: "team", label: "Team" },
  { id: "money", label: "Money" },
  { id: "email", label: "Email" },
  { id: "bookings", label: "Bookings" },
  { id: "connections", label: "Connections" },
] as const;

export type SettingsTabId = (typeof SETTINGS_TABS)[number]["id"];

const TAB_IDS = new Set<string>(SETTINGS_TABS.map((tab) => tab.id));

export function parseSettingsTab(value: string | undefined): SettingsTabId {
  return value && TAB_IDS.has(value) ? (value as SettingsTabId) : "business";
}

/** Old fragment links still open the tab that now holds that section. */
export const SETTINGS_HASH_TABS: Record<string, SettingsTabId> = {
  business: "business",
  "business-details": "business",
  notifications: "business",
  links: "business",
  "work-word": "business",
  team: "team",
  users: "team",
  money: "money",
  plan: "money",
  email: "email",
  emails: "email",
  reviews: "email",
  bookings: "bookings",
  booking: "bookings",
  connections: "connections",
};
