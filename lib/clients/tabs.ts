export const CLIENT_TABS = [
  { value: "overview", label: "Overview" },
  { value: "onboarding", label: "Onboarding" },
  { value: "review", label: "Review" },
  { value: "modules", label: "Modules" },
  { value: "bookings", label: "Bookings" },
  { value: "activity", label: "Activity" },
  { value: "actions", label: "Actions" },
  { value: "danger", label: "Danger zone" },
] as const;

export type ClientTab = (typeof CLIENT_TABS)[number]["value"];

/** An unknown or missing tab is the Overview tab, never an error. */
export function resolveClientTab(value: string | string[] | undefined): ClientTab {
  const found = CLIENT_TABS.find((tab) => tab.value === value);
  return found?.value ?? "overview";
}
