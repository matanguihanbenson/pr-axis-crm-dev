import "server-only";

import {
  buildOverpassBusinessQuery,
  buildOverpassPlaceQuery,
  parseBusinessElements,
  parsePlaceCenter,
  type FoundPlaceRow,
  type FoundSearchInput,
} from "@/lib/found-leads";

/**
 * The free public map. These are community Overpass servers, not a paid
 * service. A failed server is tried once, then the next one; the search is
 * cached by the caller so a repeat does not ask again.
 */
const ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
];

async function post(query: string): Promise<unknown> {
  let lastFailure = "The free map service did not answer.";

  for (const endpoint of ENDPOINTS) {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent": "pr-axis-crm/1.0 (found leads)",
        },
        body: new URLSearchParams({ data: query }),
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) {
        lastFailure = `The free map service answered ${response.status}.`;
        continue;
      }
      const text = await response.text();
      if (!text.trimStart().startsWith("{")) {
        lastFailure = "The free map service sent an answer this app cannot read.";
        continue;
      }
      return JSON.parse(text) as unknown;
    } catch (cause) {
      lastFailure = cause instanceof Error ? cause.message : lastFailure;
    }
  }

  throw new Error(`${lastFailure} Try again in a minute.`);
}

export async function fetchFoundPlaces(
  input: FoundSearchInput,
): Promise<{ placeFound: boolean; rows: FoundPlaceRow[] }> {
  const placeAnswer = await post(buildOverpassPlaceQuery(input.place));
  const center = parsePlaceCenter(placeAnswer);
  if (!center) return { placeFound: false, rows: [] };

  const businessAnswer = await post(
    buildOverpassBusinessQuery(input.kind, center, input.rangeKm),
  );
  return { placeFound: true, rows: parseBusinessElements(businessAnswer, center) };
}
