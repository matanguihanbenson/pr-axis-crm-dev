import { dayMonth, hasNextStep } from "@/components/client/pipeline/deal-labels";
import { formatMoney } from "@/lib/utils/money";
import type { OpportunityCard, PipelineStage } from "./types";

/**
 * The words the Pipeline board says above and across its columns. Every number
 * comes from the cards the page already read, so the band, a column header and
 * a row in the needs-a-person block cannot disagree with the board.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

export const CLOSING_SOON_DAYS = 7;
export const QUIET_BLOCK_DAYS = 14;

export type StageLike = { id: string; name: string; is_won: boolean; is_lost: boolean };

export type OpportunityFilters = {
  q: string;
  source: string;
  tag: string;
  stage: string;
  activity: string;
  owner: string;
};

export type WonSummary = {
  count: number;
  amount: number;
};

export type PipelineBoardData = {
  stages: PipelineStage[];
  cards: OpportunityCard[];
  allTags: string[];
  dealFieldValues: Record<string, Record<string, string>>;
  wonThisMonth: WonSummary;
};

const NEEDS_ATTENTION_MS = 7 * 24 * 60 * 60 * 1000;

/** The same filter rule the Pipeline page always used, now run on the loaded rows. */
export function matchesOpportunity(
  card: OpportunityCard,
  filters: OpportunityFilters,
  now = Date.now(),
): boolean {
  const q = filters.q.trim().toLowerCase();
  if (q) {
    const haystack = [
      card.title,
      card.contact.name,
      card.contact.company?.name ?? "",
      card.contact.phone ?? "",
      card.contact.email ?? "",
    ]
      .join(" ")
      .toLowerCase();
    if (!haystack.includes(q)) return false;
  }
  if (filters.source && card.contact.source !== filters.source) return false;
  if (filters.tag && !card.tags.some((tag) => tag.toLowerCase() === filters.tag.toLowerCase())) {
    return false;
  }
  if (filters.stage && card.stage_id !== filters.stage) return false;
  if (filters.owner === "none") {
    if (card.action_owner) return false;
  } else if (filters.owner && card.action_owner !== filters.owner) {
    return false;
  }

  if (filters.activity) {
    const activity = card.contact.last_activity_at
      ? new Date(card.contact.last_activity_at).getTime()
      : 0;
    const needs = !activity || now - activity > NEEDS_ATTENTION_MS;
    if (filters.activity === "needs" && !needs) return false;
    if (filters.activity === "recent" && needs) return false;
  }

  return true;
}

/** Open-stage cards only, as the board query and server previously narrowed them. */
export function openPipelineCards(
  cards: OpportunityCard[],
  stages: Array<Pick<PipelineStage, "id" | "is_won" | "is_lost">>,
): OpportunityCard[] {
  const closeStages = new Set(
    stages.filter((stage) => stage.is_won || stage.is_lost).map((stage) => stage.id),
  );
  return cards.filter((card) => !closeStages.has(card.stage_id));
}

export function pipelineTags(cards: OpportunityCard[]): string[] {
  return [...new Set(cards.flatMap((card) => card.tags))].sort((a, b) => a.localeCompare(b));
}

export type BoardColumn = {
  id: string;
  name: string;
  count: number;
  amount: number;
  /** As in "Contacted · 4 deals · $6,200". */
  header: string;
  emptySentence: string;
};

export type BoardRow = {
  id: string;
  title: string;
  person: string;
  note: string;
  href: string;
};

export type BoardSummary = {
  band: string;
  openCount: number;
  openAmount: number;
  closingThisMonth: number;
  columns: BoardColumn[];
  closing: BoardRow[];
  quiet: BoardRow[];
  closingEmpty: string;
  quietEmpty: string;
};

export const BOARD_EMPTY = {
  band: "No deal is open right now.",
  closing: "No deal closes in the next seven days without a next step.",
  quiet: "No deal has been quiet for fourteen days or more.",
} as const;

export function dealCountWords(count: number): string {
  return count === 1 ? "1 deal" : `${count} deals`;
}

export function openDealCountWords(count: number): string {
  return count === 1 ? "1 open deal" : `${count} open deals`;
}

export function stageEmptySentence(): string {
  return "No deals in this stage yet.";
}

export function wonSummary(
  rows: Array<{ value_amount: number | string | null; value_currency_code: string | null }>,
  currency: string | null,
): WonSummary {
  return {
    count: rows.length,
    amount: rows.reduce((total, row) => total + dealMoney(row, currency), 0),
  };
}

/** Whole money where it is whole, so a header reads "$6,200" and not "$6,200.00". */
export function boardMoney(amount: number, currency: string | null): string {
  return formatMoney(amount, currency).replace(/\.00$/, "");
}

/** A deal's money counts only in the business's own currency. */
function dealMoney(
  row: { value_amount: number | string | null; value_currency_code: string | null },
  currency: string | null,
): number {
  if (row.value_amount == null || currency == null) return 0;
  if (row.value_currency_code !== currency) return 0;
  const amount = Number(row.value_amount);
  return Number.isFinite(amount) ? amount : 0;
}

export function stageHeader(
  stage: StageLike,
  count: number,
  amount: number,
  currency: string | null,
): string {
  const parts = [stage.name, dealCountWords(count)];
  if (amount > 0 && currency) parts.push(boardMoney(amount, currency));
  return parts.join(" · ");
}

export function bandSentence(
  openCount: number,
  openAmount: number,
  closingThisMonth: number,
  currency: string | null,
): string {
  if (openCount === 0) return BOARD_EMPTY.band;
  const deals = openCount === 1 ? "1 deal is open" : `${openCount} deals are open`;
  const first =
    openAmount > 0 && currency
      ? `${deals} for ${boardMoney(openAmount, currency)}.`
      : `${deals}, and none has a value.`;
  const second =
    closingThisMonth === 0
      ? "No deal is expected to close this month."
      : closingThisMonth === 1
        ? "1 is expected to close this month."
        : `${closingThisMonth} are expected to close this month.`;
  return `${first} ${second}`;
}

function addDays(date: string, days: number): string {
  return new Date(new Date(`${date.slice(0, 10)}T00:00:00Z`).getTime() + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

export function monthBounds(today: string): { start: string; end: string } {
  const on = new Date(`${today.slice(0, 10)}T00:00:00Z`);
  const start = new Date(Date.UTC(on.getUTCFullYear(), on.getUTCMonth(), 1));
  const end = new Date(Date.UTC(on.getUTCFullYear(), on.getUTCMonth() + 1, 0));
  return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
}

/** Whole days since an instant, on the elapsed clock. */
function daysSince(at: string | null, now: number): number {
  if (!at) return 0;
  return Math.max(0, Math.floor((now - new Date(at).getTime()) / DAY_MS));
}

export function boardSummary(
  cards: OpportunityCard[],
  stages: StageLike[],
  options: { today: string; currency: string | null; now?: Date },
): BoardSummary {
  const now = (options.now ?? new Date(`${options.today.slice(0, 10)}T12:00:00Z`)).getTime();
  const month = monthBounds(options.today);
  const soon = addDays(options.today, CLOSING_SOON_DAYS);
  const openStages = stages.filter((stage) => !stage.is_won && !stage.is_lost);
  const openStageIds = new Set(openStages.map((stage) => stage.id));
  const open = cards.filter(
    (card) => openStageIds.has(card.stage_id) && card.closed_at === null,
  );

  const columns = openStages.map((stage) => {
    const column = open.filter((card) => card.stage_id === stage.id);
    const amount = column.reduce((total, card) => total + dealMoney(card, options.currency), 0);
    return {
      id: stage.id,
      name: stage.name,
      count: column.length,
      amount,
      header: stageHeader(stage, column.length, amount, options.currency),
      emptySentence: stageEmptySentence(),
    };
  });

  const closing = open
    .filter(
      (card) =>
        !hasNextStep(card) &&
        card.expected_close_date != null &&
        card.expected_close_date.slice(0, 10) >= options.today.slice(0, 10) &&
        card.expected_close_date.slice(0, 10) <= soon,
    )
    .sort((a, b) => (a.expected_close_date ?? "").localeCompare(b.expected_close_date ?? ""))
    .map((card) => ({
      id: card.id,
      title: card.title,
      person: card.contact.name,
      note: `Closes ${dayMonth(card.expected_close_date as string)}, no next step`,
      href: `/pipeline/${card.id}`,
    }));

  const quiet = open
    .map((card) => ({
      card,
      days: daysSince(card.contact.last_activity_at ?? card.created_at, now),
    }))
    .filter((row) => row.days >= QUIET_BLOCK_DAYS)
    .sort((a, b) => b.days - a.days)
    .map(({ card, days }) => ({
      id: card.id,
      title: card.title,
      person: card.contact.name,
      note: `Quiet for ${days} days`,
      href: `/pipeline/${card.id}`,
    }));

  return {
    band: bandSentence(open.length, columns.reduce((total, column) => total + column.amount, 0), closingThisMonth(open, month), options.currency),
    openCount: open.length,
    openAmount: columns.reduce((total, column) => total + column.amount, 0),
    closingThisMonth: closingThisMonth(open, month),
    columns,
    closing,
    quiet,
    closingEmpty: BOARD_EMPTY.closing,
    quietEmpty: BOARD_EMPTY.quiet,
  };
}

function closingThisMonth(cards: OpportunityCard[], month: { start: string; end: string }): number {
  return cards.filter(
    (card) =>
      card.expected_close_date != null &&
      card.expected_close_date.slice(0, 10) >= month.start &&
      card.expected_close_date.slice(0, 10) <= month.end,
  ).length;
}
