/** Controls that keep their own press inside a row that opens a page. */
export const ROW_INTERACTIVE =
  "a, button, input, select, textarea, label, [role='menu'], [data-no-row-nav]";

type NodeLike = {
  closest(selector: string): NodeLike | null;
  getAttribute?(name: string): string | null;
};

/**
 * The page a row opens, or null. A press on a control inside the row, or a
 * press outside every row, opens nothing. The decision is one function so both
 * the keyboard and the pointer read the same rule.
 */
export function rowLinkTarget(target: NodeLike | null | undefined): string | null {
  if (!target) return null;
  if (target.closest(ROW_INTERACTIVE)) return null;
  const row = target.closest("[data-row-href]");
  const href = row?.getAttribute?.("data-row-href") ?? null;
  return href ? href : null;
}
