import {
  effectiveLimit,
  formatCount,
  nextPlan,
  planLabel,
  type PlanLimitLineModel,
  type PlanLimitState,
} from "@/lib/limits";

/**
 * Find clients: the words, the score and the map query. This module is pure so
 * a test can prove the score matches the reason without a network or database.
 */

export const FOUND_RANGES = [1, 2, 5, 10, 25] as const;

export const FOUND_SCORE_RULE =
  "A place with a phone scores 50. No website adds 32, a street address adds 10, and opening hours add 8. Places with no phone are left out. A higher score is a better cold lead.";

export const FOUND_EMPTY = "Nothing new nearby. Try a wider range or another place.";
export const FOUND_MAP_NOTE =
  "The free map is thin in small towns, so a small town can show few or no places.";
export const FOUND_PLACE_MISSING =
  "We could not find that place on the map. Check the spelling or try a nearby town.";

export function foundRowLimitLine(state: PlanLimitState): PlanLimitLineModel | null {
  const limit = effectiveLimit(state, "find_search_rows");
  if (typeof limit !== "number") return null;
  const next = nextPlan(state.plan);
  if (!next) return null;
  const nextLimit = state.plans[next]?.limits.find_search_rows ?? null;
  if (typeof nextLimit !== "number" || nextLimit <= limit) return null;
  return {
    key: "find_search_rows",
    tone: "quiet",
    text: `${planLabel(state.plan)} shows ${formatCount(limit)} ${limit === 1 ? "row" : "rows"} per search. ${planLabel(next)} shows ${formatCount(nextLimit)}.`,
    showUpgrade: false,
    upgradePlan: null,
    upgradeLabel: null,
  };
}

export type FoundSearchInput = {
  kind: string;
  place: string;
  rangeKm: number;
};

export type FoundPlaceRow = {
  placeKey: string;
  name: string;
  address: string | null;
  phone: string;
  distanceKm: number;
  score: number;
  reason: string;
};

export type FoundSearchResult =
  | {
      status: "ok";
      rows: FoundPlaceRow[];
      cached: boolean;
      remaining: number | null;
      placeFound: boolean;
    }
  | { status: "over_cap"; message: string }
  | { status: "invalid"; message: string }
  | { status: "error"; message: string };

export type FoundSaveInput = {
  placeKey: string;
  name: string;
  phone: string;
  address: string | null;
  score: number;
  reason: string;
};

export type FoundSaveResult = {
  status: "created" | "taken" | "duplicate" | "error";
  message: string;
  contactId?: string;
};

export type MapCenter = { lat: number; lon: number };

type Tags = Record<string, string | undefined>;

const STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "around",
  "business",
  "businesses",
  "company",
  "companies",
  "in",
  "near",
  "of",
  "or",
  "place",
  "places",
  "service",
  "services",
  "shop",
  "shops",
  "store",
  "stores",
  "the",
]);

const KIND_TAGS: Array<{ test: RegExp; clauses: string[] }> = [
  {
    test: /dental|dentist|orthodont/,
    clauses: ['["amenity"="dentist"]', '["healthcare"="dentist"]', '["office"="dentist"]'],
  },
  {
    test: /clinic|doctor|medical|physician|health/,
    clauses: [
      '["amenity"="clinic"]',
      '["amenity"="doctors"]',
      '["healthcare"="doctor"]',
      '["healthcare"="clinic"]',
    ],
  },
  { test: /restaurant|eatery|diner|food/, clauses: ['["amenity"="restaurant"]', '["amenity"="fast_food"]'] },
  { test: /cafe|coffee/, clauses: ['["amenity"="cafe"]'] },
  { test: /salon|hair|barber|beauty/, clauses: ['["shop"="hairdresser"]', '["shop"="beauty"]'] },
  { test: /spa|massage/, clauses: ['["leisure"="spa"]', '["shop"="massage"]'] },
  { test: /gym|fitness/, clauses: ['["leisure"="fitness_centre"]', '["leisure"="gym"]'] },
  { test: /hotel|inn|guest/, clauses: ['["tourism"="hotel"]', '["tourism"="guest_house"]'] },
  { test: /pharmacy|drug/, clauses: ['["amenity"="pharmacy"]'] },
  { test: /bakery|bake/, clauses: ['["shop"="bakery"]'] },
  { test: /supermarket|grocery/, clauses: ['["shop"="supermarket"]', '["shop"="grocery"]'] },
  { test: /lawyer|legal|attorney/, clauses: ['["office"="lawyer"]'] },
  { test: /accountant|accounting|bookkeep/, clauses: ['["office"="accountant"]'] },
  { test: /real estate|estate agent|realtor/, clauses: ['["office"="estate_agent"]'] },
  { test: /plumb/, clauses: ['["craft"="plumber"]'] },
  { test: /electric/, clauses: ['["craft"="electrician"]'] },
  { test: /photograph/, clauses: ['["craft"="photographer"]', '["shop"="photo"]'] },
  { test: /auto|car repair|mechanic/, clauses: ['["shop"="car_repair"]', '["shop"="tyres"]'] },
  { test: /veterinar|vet\b/, clauses: ['["amenity"="veterinary"]'] },
  { test: /school|tutor|education/, clauses: ['["amenity"="school"]', '["office"="educational_institution"]'] },
  {
    test: /web|software|developer|digital|\bit\b/,
    clauses: ['["office"="it"]', '["office"="company"]', '["craft"="web_developer"]'],
  },
  {
    test: /construction|contractor|builder/,
    clauses: ['["craft"="builder"]', '["office"="construction_company"]'],
  },
  { test: /shop|store|retail/, clauses: ['["shop"]'] },
];

export function normalizeKind(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

export function normalizePlace(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

export function foundCacheKey(input: FoundSearchInput): string {
  return `found:v1:${normalizeKind(input.kind)}|${normalizePlace(input.place)}|${input.rangeKm}`;
}

export function distanceKm(a: MapCenter, b: MapCenter): number {
  const radius = 6371;
  const toRadians = (value: number) => (value * Math.PI) / 180;
  const dLat = toRadians(b.lat - a.lat);
  const dLon = toRadians(b.lon - a.lon);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * radius * Math.asin(Math.sqrt(h)) * 10) / 10;
}

function addressFromTags(tags: Tags): string | null {
  const full = tags["addr:full"]?.trim();
  if (full) return full;
  const street = [tags["addr:housenumber"], tags["addr:street"]]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(" ");
  const city = tags["addr:city"] ?? tags["addr:town"] ?? tags["addr:village"] ?? tags["addr:suburb"];
  const parts = [street || tags["addr:place"], city, tags["addr:postcode"]]
    .map((part) => part?.trim())
    .filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : null;
}

/**
 * The row's score and the sentence that explains it. A place with no phone is
 * left out because the cold list is a list to call.
 */
export function scoreFoundPlace(
  placeKey: string,
  tags: Tags,
  distance: number,
): FoundPlaceRow | null {
  const name = tags.name?.trim();
  const phone = (tags.phone ?? tags["contact:phone"] ?? tags["phone:mobile"] ?? tags["contact:mobile"])?.trim();
  if (!name || !phone) return null;

  const website = (tags.website ?? tags["contact:website"] ?? tags.url)?.trim();
  const address = addressFromTags(tags);
  const openingHours = tags.opening_hours?.trim();

  let score = 50;
  const reason = ["Has a phone."];
  if (website) {
    reason.push("Has a website.");
  } else {
    score += 32;
    reason.push("No website.");
  }
  if (address) {
    score += 10;
    reason.push("Has a street address.");
  }
  if (openingHours) {
    score += 8;
    reason.push("Has opening hours.");
  }
  reason.push(`Score ${score}.`);

  return {
    placeKey,
    name,
    address,
    phone,
    distanceKm: distance,
    score,
    reason: reason.join(" "),
  };
}

function coordinate(element: Record<string, unknown>): MapCenter | null {
  const lat = typeof element.lat === "number" ? element.lat : (element.center as { lat?: unknown } | undefined)?.lat;
  const lon = typeof element.lon === "number" ? element.lon : (element.center as { lon?: unknown } | undefined)?.lon;
  if (typeof lat !== "number" || typeof lon !== "number") return null;
  return { lat, lon };
}

export function parsePlaceCenter(json: unknown): MapCenter | null {
  const elements = Array.isArray((json as { elements?: unknown })?.elements)
    ? ((json as { elements: Array<Record<string, unknown>> }).elements)
    : [];
  const place = elements.find((element) => {
    const tags = element.tags as Tags | undefined;
    return Boolean(tags?.place) && coordinate(element) !== null;
  });
  if (place) return coordinate(place);
  const boundary = elements.find((element) => {
    const tags = element.tags as Tags | undefined;
    return tags?.boundary === "administrative" && coordinate(element) !== null;
  });
  return boundary ? coordinate(boundary) : null;
}

export function parseBusinessElements(json: unknown, center: MapCenter): FoundPlaceRow[] {
  const elements = Array.isArray((json as { elements?: unknown })?.elements)
    ? ((json as { elements: Array<Record<string, unknown>> }).elements)
    : [];
  const seen = new Set<string>();
  const rows: FoundPlaceRow[] = [];

  for (const element of elements) {
    const type = typeof element.type === "string" ? element.type : "";
    const id = typeof element.id === "number" ? element.id : null;
    if (!type || id === null) continue;
    const point = coordinate(element);
    if (!point) continue;
    const placeKey = `${type}/${id}`;
    if (seen.has(placeKey)) continue;
    const tags = (element.tags ?? {}) as Tags;
    const row = scoreFoundPlace(placeKey, tags, distanceKm(center, point));
    if (!row) continue;
    seen.add(placeKey);
    rows.push(row);
  }

  rows.sort(
    (a, b) =>
      b.score - a.score ||
      a.distanceKm - b.distanceKm ||
      a.name.localeCompare(b.name),
  );
  return rows;
}

function escapeOverpassString(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function kindHint(kind: string): string {
  const words = normalizeKind(kind)
    .split(" ")
    .filter((word) => word && !STOP_WORDS.has(word));
  const first = words[0] ?? normalizeKind(kind);
  if (first.length > 4 && first.endsWith("ies")) return `${first.slice(0, -3)}y`;
  if (first.length > 4 && /(?:ches|shes|xes|ses)$/.test(first)) return first.slice(0, -2);
  if (first.length > 4 && first.endsWith("s") && !first.endsWith("ss")) return first.slice(0, -1);
  return first;
}

export function kindClauses(kind: string): string[] {
  const normalized = normalizeKind(kind);
  const clauses = new Set<string>();
  for (const entry of KIND_TAGS) {
    if (entry.test.test(normalized)) {
      for (const clause of entry.clauses) clauses.add(clause);
    }
  }
  const hint = kindHint(kind);
  if (hint) clauses.add(`["name"~"${escapeOverpassString(escapeRegex(hint))}",i]`);
  return [...clauses];
}

export function buildOverpassPlaceQuery(place: string): string {
  const exact = escapeOverpassString(escapeRegex(place.trim()));
  return [
    "[out:json][timeout:25];",
    "(",
    `  nwr["name"~"^${exact}$",i]["place"];`,
    `  nwr["name"~"^${exact}$",i]["boundary"="administrative"];`,
    ");",
    "out center tags 10;",
  ].join("\n");
}

export function buildOverpassBusinessQuery(
  kind: string,
  center: MapCenter,
  rangeKm: number,
): string {
  const meters = Math.round(rangeKm * 1000);
  const clauses = kindClauses(kind);
  return [
    "[out:json][timeout:25];",
    "(",
    ...clauses.map(
      (clause) => `  nwr${clause}(around:${meters},${center.lat},${center.lon});`,
    ),
    ");",
    "out center tags 200;",
  ].join("\n");
}
