/** Approved words and field checks for adding a business. */

export const BUSINESS_NAME_MAX = 120;
export const BUSINESS_ADDRESS_MAX = 60;

export const ADD_BUSINESS_COPY = {
  item: "Add a business",
  title: "Add a business",
  businessName: "Business name",
  addressName: "Address name",
  addressHint: "A short name for this business's web address. Lowercase letters, numbers and hyphens.",
  create: "Create",
  cancel: "Cancel",
  addSlot: "Add a slot",
  slotAddedTitle: "Slot added",
  slotAddedMessage: "You can add one more business now.",
  businessAddedTitle: "Business added",
  businessAddedMessage: (name: string) => `${name} is ready. Finish its setup to start sending.`,
  slotKept: (priceCents: number) =>
    `This slot is yours to keep. It costs ${dollarsFromCents(priceCents)} once.`,
  slotMonthly: (monthlyCents: number) =>
    `You pay ${dollarsFromCents(monthlyCents)} a month while a business uses it. An empty slot costs nothing.`,
} as const;

export function dollarsFromCents(cents: number): string {
  const safe = Number.isFinite(cents) ? Math.max(0, Math.round(cents)) : 0;
  const whole = Math.floor(safe / 100);
  const rest = safe % 100;
  return rest === 0 ? `$${whole}` : `$${whole}.${String(rest).padStart(2, "0")}`;
}

export function businessLimitSentence(
  limit: number,
  slotPriceCents: number,
  slotMonthlyCents: number,
  plan?: { label: string; nextLabel: string | null; nextLimit: number | null },
): string {
  const count = `${limit} ${limit === 1 ? "business" : "businesses"}`;
  const slot = `add a slot for ${dollarsFromCents(slotPriceCents)} once and ${dollarsFromCents(slotMonthlyCents)} a month while a business uses it`;
  if (!plan) {
    return `You have used all ${count} on this plan. Add a slot for ${dollarsFromCents(slotPriceCents)}, then ${dollarsFromCents(slotMonthlyCents)} a month while a business uses it.`;
  }
  if (plan.nextLabel && plan.nextLimit !== null) {
    const nextCount = `${plan.nextLimit} ${plan.nextLimit === 1 ? "business" : "businesses"}`;
    return `You have used all ${count} on ${plan.label}; upgrade to ${plan.nextLabel} for ${nextCount}, or ${slot}.`;
  }
  return `You have used all ${count} on ${plan.label}; contact pr-axis to raise it, or ${slot}.`;
}

export type BusinessFieldErrors = {
  businessName?: string;
  addressName?: string;
};

export function normalizeAddressName(raw: string): string {
  return raw
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function validateBusinessInput(input: {
  businessName?: unknown;
  addressName?: unknown;
}):
  | { ok: true; businessName: string; addressName: string; slug: string }
  | { ok: false; errors: BusinessFieldErrors } {
  const errors: BusinessFieldErrors = {};
  const businessName = typeof input.businessName === "string" ? input.businessName.trim() : "";
  if (!businessName) errors.businessName = "Enter a business name.";
  else if (businessName.length > BUSINESS_NAME_MAX) errors.businessName = "Business name is too long.";

  const rawAddress = typeof input.addressName === "string" ? input.addressName.trim() : "";
  let slug = "";
  if (!rawAddress) {
    errors.addressName = "Enter an address name.";
  } else {
    slug = normalizeAddressName(rawAddress);
    if (!slug) {
      errors.addressName = "Use lowercase letters, numbers and single hyphens for the address name.";
    } else if (slug.length > BUSINESS_ADDRESS_MAX) {
      errors.addressName = "Address name is too long.";
    } else if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) {
      errors.addressName = "Use lowercase letters, numbers and single hyphens for the address name.";
    }
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, businessName, addressName: rawAddress, slug };
}
