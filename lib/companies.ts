/** The one line a company row shows about its people. */
export function companyPeopleLine(count: number): string {
  if (count === 0) return "No one yet";
  if (count === 1) return "1 person";
  return `${count} people`;
}
