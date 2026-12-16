import type { ReactNode } from "react";

export const TIMELINE_PAGE_SIZE = 20;
export const TIMELINE_MAX_PAGE = 100;

export type TimelineTone = "neutral" | "ok" | "warn" | "danger";

export type TimelineKind =
  | "note"
  | "visit"
  | "invoice"
  | "email"
  | "deal"
  | "pipeline"
  | "quote"
  | "payment";

export type TimelineEntry = {
  key: string;
  kind: TimelineKind;
  at: string;
  title: string;
  detail: string | null;
  state: string | null;
  tone: TimelineTone;
  href: string;
  secondaryHref: { href: string; label: string } | null;
  failed: boolean;
};

export type TimelineMoney = { currency: string; cents: number };

export type ActionStripCell = {
  label: string;
  value: string;
  detail: string | null;
  href: string | null;
  media?: ReactNode | null;
};

export function moneyMapToRows(map: Map<string, number>): TimelineMoney[] {
  return [...map.entries()]
    .map(([currency, cents]) => ({ currency, cents }))
    .sort((left, right) => left.currency.localeCompare(right.currency));
}
