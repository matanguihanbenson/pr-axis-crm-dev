"use client";

import Link from "next/link";
import { FollowUpEditor } from "./FollowUpEditor";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent as ReactMouseEvent } from "react";
import {
  Archive, CalendarCheck, CalendarDays, CalendarX, CircleCheck, Columns3, Ellipsis,
  Globe, Mail, MessageSquare, PencilLine, Phone, PhoneMissed, Plus, Reply,
  Settings2, Star, Tag, Trash2, Upload, type LucideIcon,
} from "lucide-react";
import { DropdownMenu } from "@astryxdesign/core/DropdownMenu";
import { Tooltip } from "@astryxdesign/core/Tooltip";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Select } from "@/components/ui/Input";
import { Card as SurfaceCard, CardBody } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { DataTable, parseSort, type Column, type SortState, type TableParams } from "@/components/shared/DataTable";
import { EmptyState } from "@/components/shared/EmptyState";
import { RowActions } from "@/components/shared/RowActions";
import { SearchField } from "@/components/shared/SearchField";
import { ViewSwitcher } from "@/components/shared/ViewSwitcher";
import { useOptimisticMutation } from "@/components/shared/useOptimisticMutation";
import { useToast } from "@/components/shared/useToast";
import { useCachedViews } from "@/components/client/useCachedViews";
import { DownloadCsvButton } from "@/components/client/DownloadCsvButton";
import { OpportunityDialog } from "./OpportunityDialog";
import { closeDateLine, dueLine, hasNextStep, quietDaysLast, quietLine } from "./pipeline/deal-labels";
import { PipelineStageSummary } from "./pipeline/PipelineStageSummary";
import {
  boardSummary,
  matchesOpportunity,
  pipelineTags,
  type BoardColumn,
  type BoardSummary,
  type OpportunityFilters,
  type PipelineBoardData,
  type WonSummary,
} from "@/lib/db/opportunities-board";
import { ManagePipelinesDialog } from "./ManagePipelinesDialog";
import { LeadActions, type LeadCloseDialog } from "./LeadActions";
import { loadPipelineViewAction, moveOpportunityAction } from "@/app/(client)/pipeline/actions";
import { setOpportunitiesArchivedAction, setOpportunitiesDeletedAction } from "@/app/(client)/bulk/actions";
import type { OpportunityCard, Pipeline, PipelineStage } from "@/lib/db/types";
import { fieldsWithValues, type FieldDef } from "@/lib/fields-words";
import { formatDate, formatRelative, sourceLabel } from "@/lib/utils/format";
import { formatMoney } from "@/lib/utils/money";
import { cn } from "@/lib/utils/cn";
import { toastFailed, toastNotSaved } from "@/lib/toast";
import {
  bulkBatches,
  bulkConfirmSentence,
  bulkCountWord,
  bulkPressLabel,
  type BulkAction,
  type BulkOutcome,
} from "@/lib/bulk";

export type PipelineFilters = OpportunityFilters;

const SOURCES = [
  { value: "manual", label: "Added by hand" },
  { value: "form", label: "Website form" },
  { value: "webchat", label: "Web chat" },
  { value: "missed_call", label: "Missed call" },
  { value: "email", label: "Email" },
  { value: "import", label: "Imported" },
];

const SOURCE_ICONS: Partial<Record<string, LucideIcon>> = {
  manual: PencilLine,
  form: Globe,
  webchat: MessageSquare,
  missed_call: PhoneMissed,
  email: Mail,
  import: Upload,
};

const FLAGS: Array<[keyof Pick<OpportunityCard["contact"], "replied" | "booked" | "no_show" | "job_done" | "review_left">, string, LucideIcon]> = [
  ["replied", "Replied", Reply],
  ["booked", "Booked", CalendarCheck],
  ["no_show", "No-show", CalendarX],
  ["job_done", "Job done", CircleCheck],
  ["review_left", "Review left", Star],
];

type PipelineState = {
  pipelineId: string;
  tab: "board" | "list";
  filters: PipelineFilters;
  sort: NonNullable<SortState>;
};

const EMPTY_FILTERS: PipelineFilters = { q: "", source: "", tag: "", stage: "", activity: "", owner: "" };
const DEFAULT_SORT: NonNullable<SortState> = { key: "created", direction: "desc" };

function pipelineHref(state: PipelineState) {
  const params = new URLSearchParams();
  params.set("pipeline", state.pipelineId);
  if (state.tab !== "board") params.set("tab", state.tab);
  if (state.filters.q) params.set("q", state.filters.q);
  if (state.filters.source) params.set("source", state.filters.source);
  if (state.filters.tag) params.set("tag", state.filters.tag);
  if (state.filters.stage) params.set("stage", state.filters.stage);
  if (state.filters.activity) params.set("activity", state.filters.activity);
  if (state.filters.owner) params.set("owner", state.filters.owner);
  if (state.sort.key !== DEFAULT_SORT.key || state.sort.direction !== DEFAULT_SORT.direction) {
    params.set("sort", state.sort.key);
    params.set("dir", state.sort.direction);
  }
  return `/pipeline?${params.toString()}`;
}

function pipelineStateFromSearch(
  search: string,
  pipelines: Pipeline[],
  fallbackPipelineId: string,
): PipelineState {
  const params = new URLSearchParams(search);
  const requested = params.get("pipeline");
  const chosen =
    pipelines.find((row) => row.id === requested) ??
    pipelines.find((row) => row.is_default) ??
    pipelines[0];
  const sort = parseSort(
    { sort: params.get("sort") ?? undefined, dir: params.get("dir") ?? undefined },
    DEFAULT_SORT,
  ) ?? DEFAULT_SORT;
  return {
    pipelineId: chosen?.id ?? fallbackPipelineId,
    tab: params.get("tab") === "list" ? "list" : "board",
    filters: {
      q: params.get("q") ?? "",
      source: params.get("source") ?? "",
      tag: params.get("tag") ?? "",
      stage: params.get("stage") ?? "",
      activity: params.get("activity") ?? "",
      owner: params.get("owner") ?? "",
    },
    sort,
  };
}

function pipelineTableParams(state: PipelineState): TableParams {
  return {
    pipeline: state.pipelineId,
    ...(state.tab !== "board" ? { tab: state.tab } : {}),
    ...(state.filters.q ? { q: state.filters.q } : {}),
    ...(state.filters.source ? { source: state.filters.source } : {}),
    ...(state.filters.tag ? { tag: state.filters.tag } : {}),
    ...(state.filters.stage ? { stage: state.filters.stage } : {}),
    ...(state.filters.activity ? { activity: state.filters.activity } : {}),
    ...(state.filters.owner ? { owner: state.filters.owner } : {}),
    ...(state.sort.key !== DEFAULT_SORT.key || state.sort.direction !== DEFAULT_SORT.direction
      ? { sort: state.sort.key, dir: state.sort.direction }
      : {}),
  };
}

export function PipelineView({
  members,userId,
  pipelines,
  archivedPipelines,
  pipeline,
  stages: initialStages,
  cards: initialCards,
  wonThisMonth,
  currency,
  canManage,
  canClose,
  tab: initialTab,
  filters: initialFilters,
  maxPipelines,
  stagesByPipeline,
  allTags: initialAllTags,
  dealFields,
  dealFieldValues: initialDealFieldValues,
  sort: initialSort,
  today,
  initialCreateOpen = false,
}: {
  pipelines: Pipeline[];
  members: Array<{id:string;label:string}>;
  userId: string;
  archivedPipelines: Pipeline[];
  pipeline: Pipeline;
  stages: PipelineStage[];
  cards: OpportunityCard[];
  wonThisMonth: WonSummary;
  currency: string | null;
  canManage: boolean;
  canClose: boolean;
  tab: "board" | "list";
  filters: PipelineFilters;
  maxPipelines: number;
  stagesByPipeline: Record<string, PipelineStage[]>;
  allTags: string[];
  dealFields: FieldDef[];
  dealFieldValues: Record<string, Record<string, string>>;
  sort: SortState;
  today: string;
  initialCreateOpen?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [createStage, setCreateStage] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(initialCreateOpen);
  const [manageOpen, setManageOpen] = useState(false);
  const [editing, setEditing] = useState<OpportunityCard | null>(null);
  const [moving, setMoving] = useState<{ id: string; stageId: string } | null>(null);
  const [closing, setClosing] = useState<{ card: OpportunityCard; dialog: LeadCloseDialog } | null>(null);
  const [dealAction, setDealAction] = useState<{ card: OpportunityCard; action: BulkAction } | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  // A phone shows the search field and one Filters button, so the board starts
  // near the top of the screen instead of below four selects.
  const [showFilters, setShowFilters] = useState(false);
  const initialState: PipelineState = {
    pipelineId: pipeline.id,
    tab: initialTab,
    filters: { ...initialFilters },
    sort: initialSort ?? DEFAULT_SORT,
  };
  const [state, setState] = useState<PipelineState>(initialState);
  const stateRef = useRef(state);
  const initialData = useMemo<PipelineBoardData>(
    () => ({
      stages: initialStages,
      cards: initialCards,
      allTags: initialAllTags,
      dealFieldValues: initialDealFieldValues,
      wonThisMonth,
    }),
    [initialStages, initialCards, initialAllTags, initialDealFieldValues, wonThisMonth],
  );
  const { data, loading, error, select, prefetch, retry, update } = useCachedViews<PipelineBoardData>({
    initialKey: pipeline.id,
    initialData,
    load: async (pipelineId) => loadPipelineViewAction({ pipelineId }),
    fallbackError: "The pipeline could not load. Try again.",
  });

  const stages = data.stages;
  const allTags = data.allTags;
  const dealFieldValues = data.dealFieldValues;
  const wonForBoard = data.wonThisMonth;
  const tab = state.tab;
  const filters = state.filters;
  const sort = state.sort;
  const selectedPipeline =
    pipelines.find((row) => row.id === state.pipelineId) ??
    pipelines.find((row) => row.is_default) ??
    pipelines[0] ??
    pipeline;
  const openStages = useMemo(
    () => stages.filter((stage) => !stage.is_won && !stage.is_lost),
    [stages],
  );

  const applyState = useCallback(
    (next: PipelineState, history: "push" | "replace" | "none") => {
      const previousPipeline = stateRef.current.pipelineId;
      stateRef.current = next;
      setState(next);
      if (next.pipelineId !== previousPipeline) select(next.pipelineId);
      if (history === "push") {
        window.history.pushState(window.history.state, "", pipelineHref(next));
      } else if (history === "replace") {
        window.history.replaceState(window.history.state, "", pipelineHref(next));
      }
    },
    [select],
  );

  useEffect(() => {
    function onPopState() {
      applyState(
        pipelineStateFromSearch(window.location.search, pipelines, stateRef.current.pipelineId),
        "none",
      );
    }
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [applyState, pipelines]);

  useEffect(() => {
    if (initialCreateOpen) setCreateOpen(true);
  }, [initialCreateOpen]);

  useEffect(() => {
    if (pipelines.length < 2) return;
    const index = pipelines.findIndex((row) => row.id === state.pipelineId);
    const neighbor = pipelines[index + 1] ?? pipelines[index - 1];
    if (neighbor) prefetch(neighbor.id);
  }, [state.pipelineId, pipelines, prefetch]);

  useEffect(() => {
    const selected = pipelines.find((row) => row.id === state.pipelineId);
    if (!pipelines.length || selected) return;
    const fallback = pipelines.find((row) => row.is_default) ?? pipelines[0];
    if (fallback) {
      applyState({ ...stateRef.current, pipelineId: fallback.id }, "replace");
    }
  }, [pipelines, state.pipelineId, applyState]);

  const {
    value: optimisticCards,
    isPending,
    mutate,
  } = useOptimisticMutation<OpportunityCard[], { id: string; stageId: string; title: string; stage: string }>({
    value: data.cards,
    action: async (_next, args) => moveOpportunityAction(args.id, args.stageId),
    onError: (_error, args) => {
      toast.show(toastNotSaved(() => move(args.id, args.stageId)));
    },
    onSuccess: (_next, args) => {
      toast.success("Stage changed", `${args.title} moved to ${args.stage}.`);
      router.refresh();
    },
  });

  async function runOpportunityAction(
    action: BulkAction,
    ids: string[],
  ): Promise<BulkOutcome> {
    let changed = 0;
    let refused = 0;
    let error: string | null = null;

    for (const batch of bulkBatches(ids)) {
      const idSet = new Set(batch);
      const rollback = update((current) => {
        const cards = current.cards.filter((card) => !idSet.has(card.id));
        if (cards.length === current.cards.length) return current;
        return { ...current, cards, allTags: pipelineTags(cards) };
      });
      let result: BulkOutcome;
      try {
        result =
          action === "archive"
            ? await setOpportunitiesArchivedAction({ ids: batch, archived: true })
            : await setOpportunitiesDeletedAction({ ids: batch, deleted: true });
      } catch {
        rollback();
        error = "The deal could not be changed. Try again.";
        break;
      }
      if (result.error) {
        if (result.changed === 0) rollback();
        error = result.error;
        break;
      }
      if (result.changed === 0 && result.refused === batch.length) rollback();
      changed += result.changed;
      refused += result.refused;
    }

    const total = ids.length;
    const outcome: BulkOutcome = {
      error,
      changed,
      refused: error ? Math.max(refused, total - changed) : refused,
    };
    if (error) {
      toast.show(toastFailed(action === "archive" ? "archive the deal" : "remove the deal", error));
    } else if (changed > 0 && refused === 0) {
      const countText = `${changed} ${bulkCountWord("deal", changed)}`;
      toast.success(
        action === "archive" ? "Deal archived" : "Deal removed",
        action === "archive"
          ? `${countText} archived.`
          : `${countText} moved to the bin for 30 days.`,
      );
    } else if (refused > 0) {
      toast.show({
        type: "warning",
        title: "The deal was not changed",
        message: `${refused} ${bulkCountWord("deal", refused)} could not be changed.`,
      });
    }
    return outcome;
  }

  const boardCards = useMemo(
    () => optimisticCards.filter((card) => matchesOpportunity(card, filters)),
    [optimisticCards, filters],
  );
  const summary = useMemo<BoardSummary>(
    () => boardSummary(boardCards, stages, { today, currency }),
    [boardCards, stages, today, currency],
  );

  function move(id: string, stageId: string) {
    const card = boardCards.find((row) => row.id === id);
    const stage = stages.find((row) => row.id === stageId);
    if (!card || !stage) return;
    setDragging(null);
    setTarget(null);
    if (stage.is_won || stage.is_lost) {
      if (canClose) setClosing({ card, dialog: stage.is_won ? "won" : "lost" });
      return;
    }
    if (card.stage_id === stageId) return;
    mutate(
      optimisticCards.map((row) => (row.id === id ? { ...row, stage_id: stageId } : row)),
      { id, stageId, title: card.title, stage: stage.name },
    );
  }

  function closeCreate() {
    setCreateOpen(false);
    setCreateStage(null);
    if (initialCreateOpen) {
      window.history.replaceState(window.history.state, "", pipelineHref(stateRef.current));
    }
  }

  function setFilter(key: keyof PipelineFilters, value: string) {
    const current = stateRef.current;
    applyState({ ...current, filters: { ...current.filters, [key]: value } }, "replace");
  }

  function changePipeline(value: string) {
    const current = stateRef.current;
    if (value === current.pipelineId) return;
    applyState(
      { ...current, pipelineId: value, filters: { ...current.filters, stage: "" } },
      "replace",
    );
  }

  function onSamePageClick(event: ReactMouseEvent<HTMLDivElement>) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    const element = event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (!(element instanceof HTMLAnchorElement)) return;
    const url = new URL(element.href, window.location.href);
    if (url.pathname !== "/pipeline") return;
    event.preventDefault();
    event.stopPropagation();
    applyState(
      pipelineStateFromSearch(url.search, pipelines, stateRef.current.pipelineId),
      "push",
    );
  }

  const activeFilters = [
    filters.source ? { key: "source", label: `Source: ${sourceLabel(filters.source)}` } : null,
    filters.tag ? { key: "tag", label: `Tag: ${filters.tag}` } : null,
    filters.stage
      ? { key: "stage", label: `Stage: ${stages.find((s) => s.id === filters.stage)?.name ?? ""}` }
      : null,
    filters.activity
      ? {
          key: "activity",
          label: filters.activity === "needs" ? "Needs attention" : "Recently active",
        }
      : null,
    filters.owner
      ? {
          key: "owner",
          label:
            filters.owner === "none"
              ? "Owner: No owner"
              : `Owner: ${members.find((member) => member.id === filters.owner)?.label ?? ""}`,
        }
      : null,
  ].filter((value): value is { key: string; label: string } => value !== null);

  const stageName = (card: OpportunityCard) =>
    stages.find((stage) => stage.id === card.stage_id)?.name ?? "None";

  const columnOf = (stageId: string): BoardColumn | undefined =>
    summary.columns.find((column) => column.id === stageId);

  const movingCard = moving && boardCards.find((card) => card.id === moving.id);

  const columns: Column<OpportunityCard>[] = [
    {
      key: "title",
      header: "Opportunity",
      sortValue: (card) => card.title.toLowerCase(),
      render: (card) => canClose ? (
        <button
          type="button"
          onClick={() => setEditing(card)}
          className="text-left font-medium text-ink underline-offset-2 hover:underline"
        >
          {card.title}
        </button>
      ) : card.title,
    },
    {
      key: "company",
      header: "Company",
      sortValue: (card) => (card.contact.company?.name ?? "").toLowerCase(),
      render: (card) => <span className="text-muted">{card.contact.company?.name ?? "None"}</span>,
    },
    {
      key: "contact",
      header: "Contact",
      sortValue: (card) => card.contact.name.toLowerCase(),
      render: (card) => <span className="text-muted">{card.contact.name}</span>,
    },
    {
      key: "stage",
      header: "Stage",
      sortValue: stageName,
      render: (card) => <span className="text-muted">{stageName(card)}</span>,
    },
    {
      key: "value",
      header: "Value",
      sortValue: (card) => card.value_amount ?? -1,
      render: (card) => (
        <span className="tabular-nums text-muted">
          {card.value_amount != null
            ? formatMoney(card.value_amount, card.value_currency_code)
            : "None"}
        </span>
      ),
    },
    {
      key: "close",
      header: "Expected close",
      sortValue: (card) => card.expected_close_date ?? "",
      render: (card) => (
        <span className="text-muted">
          {card.expected_close_date ? formatDate(card.expected_close_date) : "None"}
        </span>
      ),
    },
    {
      key: "activity",
      header: "Last activity",
      sortValue: (card) => card.contact.last_activity_at ?? "",
      render: (card) => (
        <span className="text-muted">{formatRelative(card.contact.last_activity_at)}</span>
      ),
    },
    {
      key: "created",
      header: "Created",
      sortValue: (card) => card.created_at,
      render: (card) => <span className="text-muted">{formatDate(card.created_at)}</span>,
    },
  ];

  return (
    <div className="space-y-4" onClickCapture={onSamePageClick}>
      <div className="flex flex-wrap items-center gap-2">
        <Select
          label="Pipeline"
          isLabelHidden
          value={selectedPipeline.id}
          options={pipelines.map((row) => ({
            value: row.id,
            label: `${row.name}${row.is_default ? " (default)" : ""}`,
          }))}
          onChange={changePipeline}
          className="w-48"
        />

        <ViewSwitcher
          label="Pipeline views"
          items={([
            { value: "board", label: "Board" },
            { value: "list", label: "List" },
          ] as const).map(({ value, label }) => ({
            value,
            label,
            href: pipelineHref({ ...state, tab: value }),
            isActive: tab === value,
          }))}
        />

        {/* Left aligned when the row wraps on a phone, trailing from `sm` up. */}
        <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
          <DownloadCsvButton
            kind="deals"
            params={{
              pipeline: state.pipelineId,
              q: filters.q,
              source: filters.source,
              tag: filters.tag,
              stage: filters.stage,
              activity: filters.activity,
              owner: filters.owner,
              sort: sort.key,
              dir: sort.direction,
            }}
          />
          <Button variant="secondary" icon={<Plus className="size-4" />} onClick={() => setCreateOpen(true)}>
            Create
          </Button>
          {canManage ? (
            <Button
              variant="secondary"
              icon={<Settings2 className="size-4" />}
              onClick={() => setManageOpen(true)}
            >
              Manage pipelines
            </Button>
          ) : null}
        </div>
      </div>

      <p className="text-sm text-ink">{summary.band}</p>
      {loading ? (
        <p role="status" aria-live="polite" className="text-xs text-muted">
          Loading…
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="flex flex-wrap items-center gap-2 text-xs text-danger">
          <span>{error}</span>
          <button type="button" onClick={retry} className="text-accent hover:underline">
            Try again
          </button>
        </p>
      ) : null}

      <SurfaceCard>
        <CardBody className="flex flex-wrap items-end gap-2 p-3">
          <SearchField
            label="Search deals"
            value={filters.q}
            onChange={(value) => setFilter("q", value)}
            placeholder="Deal title or contact name"
            showLabel
            className="min-w-56 flex-1"
          />
          <Button
            variant="secondary"
            size="sm"
            className="md:hidden"
            aria-expanded={showFilters}
            onClick={() => setShowFilters((open) => !open)}
          >
            {showFilters ? "Hide filters" : "Filters"}
          </Button>
          <div className={cn("contents", showFilters ? undefined : "hidden md:contents")}>
            {members.length > 1 ? (
              <Select
                label="Owner"
                value={filters.owner}
                options={[
                  { value: "", label: "Any owner" },
                  { value: "none", label: "No owner" },
                  ...members.map((member) => ({ value: member.id, label: member.label })),
                ]}
                onChange={(value) => setFilter("owner", value)}
                className="w-40"
              />
            ) : null}
            <Select
              label="Source"
              value={filters.source}
              options={[{ value: "", label: "Any source" }, ...SOURCES]}
              onChange={(value) => setFilter("source", value)}
              className="w-36"
            />
            <Select
              label="Tag"
              value={filters.tag}
              options={[
                { value: "", label: "Any tag" },
                ...allTags.map((tag) => ({ value: tag, label: tag })),
              ]}
              onChange={(value) => setFilter("tag", value)}
              className="w-36"
            />
            <Select
              label="Activity"
              value={filters.activity}
              options={[
                { value: "", label: "Any activity" },
                { value: "needs", label: "Needs attention" },
                { value: "recent", label: "Recently active" },
              ]}
              onChange={(value) => setFilter("activity", value)}
              className="w-40"
            />
            <Select
              label="Stage"
              value={filters.stage}
              options={[
                { value: "", label: "Any stage" },
                ...stages.map((stage) => ({ value: stage.id, label: stage.name })),
              ]}
              onChange={(value) => setFilter("stage", value)}
              className="w-36"
            />
          </div>

          {activeFilters.map((filter) => (
          <Link
            key={filter.key}
            href={pipelineHref({
              ...state,
              filters: { ...filters, [filter.key]: "" },
            })}
            className="inline-flex items-center gap-1 rounded-control border border-hairline px-2 py-1 text-[0.6875rem] text-muted hover:text-ink"
          >
            {filter.label}
            <span aria-hidden>x</span>
          </Link>
        ))}
          {(activeFilters.length > 0 || filters.q) ? (
            <Link
              href={pipelineHref({ ...state, filters: EMPTY_FILTERS })}
              className="pb-2 text-[0.6875rem] text-accent hover:underline"
            >
              Clear all
            </Link>
          ) : null}
        </CardBody>
      </SurfaceCard>

      <PipelineStageSummary
        summary={summary}
        wonThisMonth={wonForBoard}
        currency={currency}
      />

      {tab === "board" ? (
        <SurfaceCard>
          <CardBody className="grid gap-3 p-3 sm:grid-cols-2">
            <div>
              <h2 className="text-xs font-medium text-ink">Closes within 7 days, no next step</h2>
              {summary.closing.length === 0 ? (
                <p className="mt-1 text-xs text-muted">{summary.closingEmpty}</p>
              ) : (
                <ul className="mt-1 space-y-1">
                  {summary.closing.map((row) => (
                    <li key={row.id}>
                      <Link
                        href={row.href}
                        className="flex flex-wrap items-baseline gap-x-2 text-xs text-accent underline-offset-2 hover:underline"
                      >
                        <span className="font-medium">{row.title}</span>
                        <span className="text-muted">{row.person}</span>
                        <span className="text-muted">{row.note}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <h2 className="text-xs font-medium text-ink">Quiet for 14 days or more</h2>
              {summary.quiet.length === 0 ? (
                <p className="mt-1 text-xs text-muted">{summary.quietEmpty}</p>
              ) : (
                <ul className="mt-1 space-y-1">
                  {summary.quiet.map((row) => (
                    <li key={row.id}>
                      <Link
                        href={row.href}
                        className="flex flex-wrap items-baseline gap-x-2 text-xs text-accent underline-offset-2 hover:underline"
                      >
                        <span className="font-medium">{row.title}</span>
                        <span className="text-muted">{row.person}</span>
                        <span className="text-muted">{row.note}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </CardBody>
        </SurfaceCard>
      ) : null}

      {tab === "board" ? (
        boardCards.length === 0 ? (
          <EmptyState
            headingLevel={2}
            icon={Columns3}
            title="No leads on the board"
            description="A lead appears here when it comes in. Add one from the Leads page."
            action={
              <Button href="/leads" variant="primary">
                Open Leads
              </Button>
            }
          />
        ) : (
          <div className={cn("hidden gap-3 md:flex", isPending && "opacity-70")}>
            {stages.map((stage) => {
              if (stage.is_won || stage.is_lost) {
                return (
                  <section
                    key={stage.id}
                    aria-label={stage.name}
                    onDragOver={(event) => {
                      if (!dragging || !canClose) return;
                      event.preventDefault();
                      setTarget(stage.id);
                    }}
                    onDragLeave={() => setTarget(current => current === stage.id ? null : current)}
                    onDrop={(event) => {
                      event.preventDefault();
                      if (dragging && canClose) move(dragging, stage.id);
                    }}
                    className={cn(
                      "min-w-0 flex-1 rounded-card border border-dashed p-3",
                      target === stage.id ? "border-accent" : "border-hairline",
                    )}
                  >
                    <h2 className="text-xs font-medium text-ink">{stage.name}</h2>
                    <p className="mt-1 text-xs text-muted">Drop here to close</p>
                  </section>
                );
              }
              const column = boardCards
                .filter((card) => card.stage_id === stage.id)
                .sort((a, b) => a.position - b.position);
              const heading = columnOf(stage.id);
              return (
                <section
                  key={stage.id}
                  aria-label={stage.name}
                  onDragOver={(event: DragEvent<HTMLElement>) => {
                    event.preventDefault();
                    setTarget(stage.id);
                  }}
                  onDragLeave={() => setTarget((current) => (current === stage.id ? null : current))}
                  onDrop={(event: DragEvent<HTMLElement>) => {
                    event.preventDefault();
                    if (dragging) move(dragging, stage.id);
                  }}
                  className={cn(
                    "flex min-h-96 w-0 flex-1 flex-col rounded-card border bg-surface",
                    target === stage.id ? "border-accent/40" : "border-hairline",
                  )}
                >
                  <div className="border-b border-hairline px-3 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-medium break-words text-ink">
                        {heading?.header ?? stage.name}
                      </p>
                      <button
                        type="button"
                        aria-label={`Quick add to ${stage.name}`}
                        onClick={() => {
                          setCreateStage(stage.id);
                          setCreateOpen(true);
                        }}
                        className="text-muted hover:text-ink"
                      >
                        <Plus className="size-3.5" aria-hidden />
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-1 flex-col gap-2 p-2">
                    {column.length === 0 ? (
                      <p className="px-1 py-4 text-xs text-muted">
                        {heading?.emptySentence ?? `${stage.name} has no card yet.`}
                      </p>
                    ) : (
                      column.map((card) => (
                        <Card
                          key={card.id}
                          card={card}
                          members={members}
                          onEdit={() => setEditing(card)}
                          onCloseLead={canClose ? dialog => setClosing({ card, dialog }) : undefined}
                          onArchive={() => setDealAction({ card, action: "archive" })}
                          onRemove={() => setDealAction({ card, action: "remove" })}
                          drag={{
                            onStart: () => setDragging(card.id),
                            onEnd: () => setDragging(null),
                          }}
                        />
                      ))
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        )
      ) : null}

      {tab === "board" && boardCards.length > 0 ? (
        <div className="space-y-5 md:hidden">
          {openStages.map((stage) => {
            const column = boardCards
              .filter((card) => card.stage_id === stage.id)
              .sort((a, b) => a.position - b.position);
            const heading = columnOf(stage.id);
            return (
              <section key={stage.id}>
                <div className="mb-2 flex items-center justify-between">
                  <h2 className="text-sm font-medium text-ink">
                    {heading?.header ?? stage.name}
                  </h2>
                </div>
                {column.length === 0 ? (
                  <p className="rounded-control border border-dashed border-hairline px-3 py-3 text-xs text-muted">
                    {heading?.emptySentence ?? `${stage.name} has no card yet.`}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {column.map((card) => (
                                              <Card
                          key={card.id}
                          card={card}
                          members={members}
                          onEdit={() => setEditing(card)}
                          onCloseLead={canClose ? dialog => setClosing({ card, dialog }) : undefined}
                          onArchive={() => setDealAction({ card, action: "archive" })}
                          onRemove={() => setDealAction({ card, action: "remove" })}
                        />
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      ) : null}

      {tab === "list" ? (
        <DataTable
          columns={columns}
          rows={boardCards}
          getRowKey={(card) => card.id}
          actions={(card) => (
            <RowActions
              name={card.title}
              items={[
                { label: "Open deal", icon: "view", href: `/pipeline/${card.id}` },
                canClose && { label: "Edit deal", icon: "edit", onSelect: () => setEditing(card) },
                canClose && openStages.length > 1 && {
                  label: "Move deal",
                  icon: "move",
                  disabled: isPending,
                  onSelect: () => setMoving({ id: card.id, stageId: card.stage_id }),
                },
                {
                  label: "Archive",
                  icon: "archive",
                  confirm: {
                    title: bulkPressLabel("archive", "deal", 1),
                    description: bulkConfirmSentence("archive", "deal", 1),
                    confirmLabel: bulkPressLabel("archive", "deal", 1),
                  },
                  onSelect: async () => {
                    await runOpportunityAction("archive", [card.id]);
                  },
                },
                {
                  label: "Remove",
                  icon: "delete",
                  destructive: true,
                  confirm: {
                    title: bulkPressLabel("remove", "deal", 1),
                    description: bulkConfirmSentence("remove", "deal", 1),
                    confirmLabel: bulkPressLabel("remove", "deal", 1),
                  },
                  onSelect: async () => {
                    await runOpportunityAction("remove", [card.id]);
                  },
                },
              ]}
            />
          )}
          sort={sort}
          sortBasePath="/pipeline"
          sortParams={pipelineTableParams(state)}
          empty={
            <EmptyState
              headingLevel={2}
              icon={Columns3}
              title="No opportunities match"
              description="Change a filter or create the first opportunity in this pipeline."
            />
          }
        />
      ) : null}

      {dealAction ? (
        <ConfirmDialog
          open
          title={bulkPressLabel(dealAction.action, "deal", 1)}
          description={bulkConfirmSentence(dealAction.action, "deal", 1)}
          confirmLabel={bulkPressLabel(dealAction.action, "deal", 1)}
          destructive={dealAction.action === "remove"}
          onClose={() => setDealAction(null)}
          onConfirm={async () => {
            await runOpportunityAction(dealAction.action, [dealAction.card.id]);
          }}
        />
      ) : null}

      {tab === "list" && canClose && moving && movingCard && (
        <ConfirmDialog
          open
          title="Move deal"
          description={movingCard.title}
          confirmLabel="Move"
          destructive={false}
          confirmDisabled={isPending || moving.stageId === movingCard.stage_id || !openStages.some((stage) => stage.id === moving.stageId)}
          onConfirm={() => move(moving.id, moving.stageId)}
          onClose={() => setMoving(null)}
        >
          <Select
            label="Stage"
            value={moving.stageId}
            options={openStages.map((stage) => ({ value: stage.id, label: stage.name }))}
            onChange={(stageId) => setMoving({ ...moving, stageId })}
          />
        </ConfirmDialog>
      )}

      <OpportunityDialog
        open={createOpen}
        onClose={closeCreate}
        pipelineId={selectedPipeline.id}
        stages={openStages}
        currency={currency}
        initialStageId={createStage ?? undefined}
        fields={fieldsWithValues(dealFields, undefined)}
      />

      <OpportunityDialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        pipelineId={selectedPipeline.id}
        stages={openStages}
        currency={currency}
        key={editing?.id ?? "edit"}
        opportunity={editing}
        fields={editing ? fieldsWithValues(dealFields, dealFieldValues[editing.id]) : []}
        followUp={editing && data.cards.filter(card => card.id === editing.id).map(card =>
          <FollowUpEditor key={card.updated_at} opportunity={card} members={members} userId={userId} />
        )}
      />

      {closing && (
        <LeadActions
          initialDialog={closing.dialog}
          onDismiss={() => setClosing(null)}
          leads={[{
            id: closing.card.contact.id,
            name: closing.card.contact.name,
            phone: closing.card.contact.phone,
            email: closing.card.contact.email,
            companyId: closing.card.contact.company?.id ?? null,
            companyName: closing.card.contact.company?.name ?? null,
            notes: null,
            lifecycle: "lead",
          }]}
        />
      )}

      <ManagePipelinesDialog
        open={manageOpen}
        onClose={() => setManageOpen(false)}
        pipelines={pipelines}
        archivedPipelines={archivedPipelines}
        stagesByPipeline={stagesByPipeline}
        currency={currency}
        maxPipelines={maxPipelines}
      />
    </div>
  );
}

function Card({
  card,
  members,
  onEdit,
  onCloseLead,
  onArchive,
  onRemove,
  drag,
}: {
  card: OpportunityCard;
  members: Array<{ id: string; label: string }>;
  onEdit: () => void;
  onCloseLead?: (dialog: LeadCloseDialog) => void;
  onArchive: () => void;
  onRemove: () => void;
  drag?: { onStart: () => void; onEnd: () => void };
}) {
  const shownTags = card.tags.slice(0, 3);
  const extraTags = card.tags.length - shownTags.length;
  const close = closeDateLine(card.expected_close_date);
  const due = dueLine(card.action_due);
  const owner = card.action_owner
    ? (members.find((member) => member.id === card.action_owner)?.label ?? null)
    : null;
  const quietText = quietLine(quietDaysLast(card.contact.last_activity_at));
  const identity = [
    card.contact.company?.name,
    card.contact.name === card.title ? null : card.contact.name,
  ].filter(Boolean).join(" · ");

  return (
    <article
      {...(drag
        ? {
            draggable: true,
            onDragStart: drag.onStart,
            onDragEnd: drag.onEnd,
          }
        : {})}
      className={cn(
        "rounded-control border border-hairline bg-raised p-2.5",
        drag && "cursor-grab active:cursor-grabbing",
      )}
    >
      <div className="flex items-start gap-2">
        {/* The body is one link, so the whole card is a tap target on a phone. */}
        <Link
          href={`/pipeline/${card.id}`}
          draggable={false}
          className="block min-w-0 flex-1 rounded-control focus-visible:outline-2 focus-visible:outline-accent"
        >
          <span className="block break-words text-sm font-medium text-ink">{card.title}</span>
          {identity && (
            <span className="mt-0.5 block text-xs break-words text-muted">{identity}</span>
          )}
          <span className="mt-1 block text-xs break-words text-muted">
            {hasNextStep(card)
              ? ["Next", card.next_action, due, owner].filter(Boolean).join(" · ")
              : "No next step"}
          </span>
          {close && <span className="block text-xs text-muted">{close}</span>}
          {quietText && <span className="block text-xs text-warn">{quietText}</span>}

          {shownTags.length > 0 ? (
            <span className="mt-1.5 flex flex-wrap gap-1">
              {shownTags.map((tag) => (
                <Badge key={tag}>{tag}</Badge>
              ))}
              {extraTags > 0 ? <Badge>+{extraTags}</Badge> : null}
            </span>
          ) : null}

          {card.value_amount != null ? (
            <span className="mt-1.5 block text-xs font-medium tabular-nums text-ink">
              {formatMoney(card.value_amount, card.value_currency_code)}
            </span>
          ) : null}
        </Link>
        <DropdownMenu
          items={[
            { id: "edit", label: "Edit deal", onClick: onEdit },
            ...(onCloseLead
              ? [
                  { id: "won", label: "Mark won", onClick: () => onCloseLead("won") },
                  { id: "lost", label: "Mark lost", onClick: () => onCloseLead("lost") },
                  { id: "later", label: "Set later", onClick: () => onCloseLead("later") },
                ]
              : []),
            {
              id: "archive",
              label: "Archive",
              icon: <Archive aria-hidden className="size-4" />,
              onClick: onArchive,
            },
            {
              id: "remove",
              label: "Remove",
              icon: <Trash2 aria-hidden className="size-4" />,
              variant: "destructive",
              onClick: onRemove,
            },
          ]}
          renderTrigger={trigger => (
            <button {...trigger} type="button" aria-label={`Actions for ${card.title}`} className="touch-target shrink-0 rounded-control text-muted hover:text-ink">
              <Ellipsis aria-hidden className="size-4" />
            </button>
          )}
        />
      </div>

      <footer className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-hairline pt-2 text-muted">
        {card.contact.phone && (
          <Tooltip content={card.contact.phone}>
            <a
              href={`tel:${card.contact.phone}`}
              aria-label={`Call ${card.contact.name} at ${card.contact.phone}`}
              draggable={false}
              className="touch-target inline-flex size-6 items-center justify-center rounded-control hover:bg-surface hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
            >
              <Phone className="size-3.5" aria-hidden />
            </a>
          </Tooltip>
        )}
        <CardMetadataIcon icon={SOURCE_ICONS[card.contact.source] ?? Tag} label={`Source: ${sourceLabel(card.contact.source)}`} />
        {card.message_count > 0 && (
          <CardMetadataIcon
            icon={MessageSquare}
            label={`${card.message_count} ${card.message_count === 1 ? "message" : "messages"}`}
            count={card.message_count}
          />
        )}
        {FLAGS.filter(([flag]) => card.contact[flag]).map(([flag, label, icon]) => (
          <CardMetadataIcon key={flag} icon={icon} label={label} className={flag === "no_show" ? "text-danger" : "text-ok"} />
        ))}
        {card.next_appointment && (
          <CardMetadataIcon
            icon={CalendarDays}
            label={`Next appointment: ${formatDate(card.next_appointment)}`}
          />
        )}
      </footer>
    </article>
  );
}

function CardMetadataIcon({ icon: Icon, label, count, className }: {
  icon: LucideIcon;
  label: string;
  count?: number;
  className?: string;
}) {
  return (
    <Tooltip content={label}>
      <span
        role="img"
        aria-label={label}
        tabIndex={0}
        className={cn("inline-flex min-h-6 items-center gap-1 rounded-control px-1 text-xs tabular-nums focus-visible:outline-2 focus-visible:outline-accent", className)}
      >
        <Icon className="size-3.5" aria-hidden />
        {count != null && <span aria-hidden>{count}</span>}
      </span>
    </Tooltip>
  );
}
