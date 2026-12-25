/** Switcher rows for open business slots. */

export const SWITCHER_SLOT_COPY = {
  label: "Available Slot",
  description: "Add a business",
  unreadable: "Could not check your open slots.",
} as const;

export type SwitcherSlotState =
  | { kind: "slots"; count: number }
  | { kind: "unreadable" }
  | { kind: "none" };

/**
 * Only the owner sees slot rows. Staff and owners with no open place see no
 * slot rows and no notice. An unreadable count never becomes a guessed number.
 */
export function switcherSlotState({
  canAddBusiness,
  availableSlots,
  slotsUnreadable = false,
}: {
  canAddBusiness: boolean;
  availableSlots: number;
  slotsUnreadable?: boolean;
}): SwitcherSlotState {
  if (!canAddBusiness) return { kind: "none" };
  if (slotsUnreadable || !Number.isFinite(availableSlots)) return { kind: "unreadable" };
  const count = Math.max(0, Math.floor(availableSlots));
  return count > 0 ? { kind: "slots", count } : { kind: "none" };
}
