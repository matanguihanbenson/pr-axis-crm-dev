import type { ReportKey } from "@/lib/db/reports";

export const REPORT_RANGE_SLUGS = [
  "this-month",
  "last-month",
  "this-quarter",
  "this-year",
] as const;

export type ReportRangeSlug = (typeof REPORT_RANGE_SLUGS)[number];

const KEY_BY_SLUG: Record<ReportRangeSlug, ReportKey> = {
  "this-month": "this_month",
  "last-month": "last_month",
  "this-quarter": "this_quarter",
  "this-year": "this_year",
};

const SLUG_BY_KEY: Record<ReportKey, ReportRangeSlug> = {
  this_month: "this-month",
  last_month: "last-month",
  this_quarter: "this-quarter",
  this_year: "this-year",
};

const TITLE_BY_SLUG: Record<ReportRangeSlug, string> = {
  "this-month": "This month",
  "last-month": "Last month",
  "this-quarter": "This quarter",
  "this-year": "This year",
};

export function parseReportRangeSlug(
  value: string | string[] | null | undefined,
): ReportRangeSlug | null {
  if (Array.isArray(value)) return null;
  if (typeof value !== "string") return null;
  return value in KEY_BY_SLUG ? (value as ReportRangeSlug) : null;
}

export function reportSlugForKey(key: ReportKey): ReportRangeSlug {
  return SLUG_BY_KEY[key];
}

export function reportKeyForSlug(slug: ReportRangeSlug): ReportKey {
  return KEY_BY_SLUG[slug];
}

export function reportRangeTitle(slug: ReportRangeSlug): string {
  return TITLE_BY_SLUG[slug];
}

export type InvoiceReportFilter = "payments" | "unpaid";

export type InvoiceReportQuery = {
  slug: ReportRangeSlug;
  key: ReportKey;
  filter: InvoiceReportFilter;
};

export type VisitsReportQuery = {
  slug: ReportRangeSlug;
  key: ReportKey;
};

export type PipelineReportQuery = {
  slug: ReportRangeSlug;
  key: ReportKey;
  outcome: "won" | "lost";
};

/** Missing or unknown range values fall back to the plain list. */
export function parseInvoiceReportQuery(params: {
  range?: string;
  filter?: string;
}): InvoiceReportQuery | null {
  const slug = parseReportRangeSlug(params.range);
  if (!slug) return null;
  if (params.filter !== "payments" && params.filter !== "unpaid") return null;
  return { slug, key: KEY_BY_SLUG[slug], filter: params.filter };
}

/** Missing or unknown range values fall back to the plain list. */
export function parseVisitsReportQuery(params: {
  range?: string;
  status?: string;
}): VisitsReportQuery | null {
  const slug = parseReportRangeSlug(params.range);
  if (!slug || params.status !== "completed") return null;
  return { slug, key: KEY_BY_SLUG[slug] };
}

/** Missing or unknown range values fall back to the plain pipeline. */
export function parsePipelineReportQuery(params: {
  range?: string;
  outcome?: string;
}): PipelineReportQuery | null {
  const slug = parseReportRangeSlug(params.range);
  if (!slug || (params.outcome !== "won" && params.outcome !== "lost")) return null;
  return { slug, key: KEY_BY_SLUG[slug], outcome: params.outcome };
}

export function reportInvoicesHref(
  slug: ReportRangeSlug,
  filter: InvoiceReportFilter,
): string {
  return `/invoices?range=${slug}&filter=${filter}`;
}

export function reportVisitsHref(
  slug: ReportRangeSlug,
  serviceId?: string | null,
): string {
  const query = new URLSearchParams({ range: slug, status: "completed" });
  if (serviceId) query.set("service", serviceId);
  return `/visits?${query.toString()}`;
}

export function reportPipelineHref(
  slug: ReportRangeSlug,
  outcome: "won" | "lost",
): string {
  return `/pipeline?range=${slug}&outcome=${outcome}`;
}
