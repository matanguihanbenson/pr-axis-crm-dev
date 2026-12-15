export type PlanChangeImpact = {
  tenantId: string;
  ownerId: string | null;
  currentPlan: string;
  newPlan: string;
  downgrade: boolean;
  businessCount: number;
  openSlots: number;
  newLimit: number;
  allowance: number;
  readOnlyCount: number;
  seatsUsed: number;
  seatsOver: number;
};

/** One confirmation line for an admin plan change. */
export function downgradeConfirmationLine(input: {
  planLabel: string;
  businessCount: number;
  readOnlyCount: number;
  seatsOver?: number;
}): string {
  const businessWord = input.businessCount === 1 ? "business" : "businesses";
  const base =
    input.readOnlyCount > 0
      ? `This account goes to ${input.planLabel}. ${input.readOnlyCount} of its ${input.businessCount} ${businessWord} will become read-only until slots are added.`
      : `This account goes to ${input.planLabel}. No businesses will become read-only.`;
  const seats = Math.max(0, Math.floor(input.seatsOver ?? 0));
  if (seats === 0) return base;
  return `${base} ${seats} ${seats === 1 ? "seat is" : "seats are"} over the new limit and will be trimmed by the owner.`;
}
