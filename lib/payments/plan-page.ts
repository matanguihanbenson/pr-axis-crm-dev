import "server-only";

/**
 * The plan page reads that nothing else needs first. They are started together
 * so the page costs the slowest read, not the sum of all of them. The live
 * provider read is not here: it streams into the card after the stored plan
 * paints.
 */
export async function readPlanPageInputs<T extends Record<string, () => Promise<unknown>>>(readers: T) {
  const entries = Object.entries(readers) as Array<[keyof T & string, () => Promise<unknown>]>;
  const values = await Promise.all(entries.map(([, read]) => read()));
  return Object.fromEntries(entries.map(([key], index) => [key, values[index]])) as {
    [K in keyof T]: Awaited<ReturnType<T[K]>>;
  };
}
