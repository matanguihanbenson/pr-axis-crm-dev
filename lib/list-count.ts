/** The count line above a list: the total, or the matching count of it. */
export function listCountLine({
  shown,
  total,
  one,
  many,
}: {
  shown: number;
  total: number | null;
  one: string;
  many: string;
}): string {
  const count = shown.toLocaleString("en-US");
  if (total === null || total === shown) return `${count} ${shown === 1 ? one : many}`;
  return `${count} of ${total.toLocaleString("en-US")} ${many}`;
}
