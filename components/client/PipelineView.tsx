"use client";

import Link from "next/link";
import { FollowUpEditor } from "./FollowUpEditor";
import { useRouter } from "next/navigation";
import { useState, type DragEvent } from "react";
import {
  CalendarCheck, CalendarDays, CalendarX, CircleCheck, Columns3, Ellipsis,
  Globe, Mail, MessageSquare, PencilLine, Phone, PhoneMissed, Plus, Reply,
  Settings2, Star, Tag, Upload, type LucideIcon,
} from "lucide-react";
import { DropdownMenu } from "@astryxdesign/core/DropdownMenu";
import { Tooltip } from "@astryxdesign/core/Tooltip";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Select } from "@/components/ui/Input";
import { Card as SurfaceCard, CardBody } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { DataTable, type Column, type SortState, type TableParams } from "@/components/shared/DataTable";
import { EmptyState } from "@/components/shared/EmptyState";
import { LiveSearchField } from "@/components/shared/LiveSearchField";
import { RowActions } from "@/components/shared/RowActions";
import { useFilterUrl } from "@/components/shared/useFilterUrl";
import { ViewSwitcher } from "@/components/shared/ViewSwitcher";
import { useOptimisticMutation } from "@/components/shared/useOptimisticMutation";
import { useToast } from "@/components/shared/useToast";
import { OpportunityDialog } from "./OpportunityDialog";
import { closeDateLine, dueLine, hasNextStep, quietDaysLast, quietLine } from "./pipeline/deal-labels";
import type { BoardColumn, BoardSummary } from "@/lib/db/opportunities-board";
import { ManagePipelinesDialog } from "./ManagePipelinesDialog";
import { LeadActions, type LeadCloseDialog } from "./LeadActions";
import { moveOpportunityAction } from "@/app/(client)/pipeline/actions";
import type { OpportunityCard, Pipeline, PipelineStage } from "@/lib/db/types";
import { fieldsWithValues, type FieldDef } from "@/lib/fields-words";
import { formatDate, formatRelative, sourceLabel } from "@/lib/utils/format";
import { formatMoney } from "@/lib/utils/money";
import { cn } from "@/lib/utils/cn";
import { toastNotSaved } from "@/lib/toast";

export type PipelineFilters = {
  q: string;
  source: string;
  tag: string;
  stage: string;
  activity: string;
};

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

function withParam(current: URLSearchParams, key: string, value: string | null) {
  const next = new URLSearchParams(current.toString());
  if (value) next.set(key, value);
  else next.delete(key);
  return `/pipeline?${next.toString()}`;
}

export function PipelineView({
  members,userId,
  pipelines,
  archivedPipelines,
  pipeline,
  stages,
  cards,
  currency,
  canManage,
  canClose,
  tab,
  filters,
  summary,
  maxPipelines,
  stagesByPipeline,
  allTags,
  dealFields,
  dealFieldValues,
  sort,
  sortParams,
}: {
  pipelines: Pipeline[];
  members: Array<{id:string;label:string}>;
  userId: string;
  archivedPipelines: Pipeline[];
  pipeline: Pipeline;
  stages: PipelineStage[];
  cards: OpportunityCard[];
  currency: string | null;
  canManage: boolean;
  canClose: boolean;
  tab: "board" | "list";
  filters: PipelineFilters;
  summary: BoardSummary;
  maxPipelines: number;
  stagesByPipeline: Record<string, PipelineStage[]>;
  allTags: string[];
  dealFields: FieldDef[];
  dealFieldValues: Record<string, Record<string, string>>;
  sort: SortState;
  sortParams: TableParams;
}) {
  const router = useRouter();
  const toast = useToast();
  const [createStage, setCreateStage] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const [editing, setEditing] = useState<OpportunityCard | null>(null);
  const [moving, setMoving] = useState<{ id: string; stageId: string } | null>(null);
  const [closing, setClosing] = useState<{ card: OpportunityCard; dialog: LeadCloseDialog } | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  // A phone shows the search field and one Filters button, so the board starts
  // near the top of the screen instead of below four selects.
  const [showFilters, setShowFilters] = useState(false);
  const push = useFilterUrl();
  const openStages = stages.filter(stage => !stage.is_won && !stage.is_lost);

  const {
    value: boardCards,
    isPending,
    mutate,
  } = useOptimisticMutation<OpportunityCard[], { id: string; stageId: string; title: string; stage: string }>({
    value: cards,
    action: async (_next, args) => moveOpportunityAction(args.id, args.stageId),
    onError: (_error, args) => {
      toast.show(toastNotSaved(() => move(args.id, args.stageId)));
    },
    onSuccess: (_next, args) => {
      toast.success("Stage changed", `${args.title} moved to ${args.stage}.`);
      router.refresh();
    },
  });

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
      boardCards.map((row) => (row.id === id ? { ...row, stage_id: stageId } : row)),
      { id, stageId, title: card.title, stage: stage.name },
    );
  }

  const params = new URLSearchParams({
    pipeline: pipeline.id,
    ...(tab !== "board" ? { tab } : {}),
    ...(filters.q ? { q: filters.q } : {}),
    ...(filters.source ? { source: filters.source } : {}),
    ...(filters.tag ? { tag: filters.tag } : {}),
    ...(filters.stage ? { stage: filters.stage } : {}),
    ...(filters.activity ? { activity: filters.activity } : {}),
  });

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
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Select
          label="Pipeline"
          isLabelHidden
          value={pipeline.id}
          options={pipelines.map((row) => ({
            value: row.id,
            label: `${row.name}${row.is_default ? " (default)" : ""}`,
          }))}
          onChange={(value) => push({ pipeline: value, stage: null })}
          className="w-48"
        />

        <ViewSwitcher
          label="Pipeline views"
          items={([
            { value: "board", label: "Board" },
            { value: "list", label: "List" },
          ] as const).map(({ value, label }) => {
            const next = new URLSearchParams(params.toString());
            if (value === "board") next.delete("tab");
            else next.set("tab", value);
            return { value, label, href: `/pipeline?${next.toString()}`, isActive: tab === value };
          })}
        />

        {/* Left aligned when the row wraps on a phone, trailing from `sm` up. */}
        <div className="flex items-center gap-2 sm:ml-auto">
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

      <SurfaceCard>
        <CardBody className="flex flex-wrap items-end gap-2 p-3">
          <LiveSearchField
            param="q"
            initial={filters.q}
            label="Search opportunities"
            placeholder="Search title, name, company, phone or email"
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
            <Select
              label="Source"
              value={filters.source}
              options={[{ value: "", label: "Any source" }, ...SOURCES]}
              onChange={(value) => push({ source: value }, { resetPage: true })}
              className="w-36"
            />
            <Select
              label="Tag"
              value={filters.tag}
              options={[
                { value: "", label: "Any tag" },
                ...allTags.map((tag) => ({ value: tag, label: tag })),
              ]}
              onChange={(value) => push({ tag: value }, { resetPage: true })}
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
              onChange={(value) => push({ activity: value }, { resetPage: true })}
              className="w-40"
            />
            <Select
              label="Stage"
              value={filters.stage}
              options={[
                { value: "", label: "Any stage" },
                ...stages.map((stage) => ({ value: stage.id, label: stage.name })),
              ]}
              onChange={(value) => push({ stage: value }, { resetPage: true })}
              className="w-36"
            />
          </div>

          {activeFilters.map((filter) => (
          <Link
            key={filter.key}
            href={withParam(params, filter.key, null)}
            className="inline-flex items-center gap-1 rounded-control border border-hairline px-2 py-1 text-[0.6875rem] text-muted hover:text-ink"
          >
            {filter.label}
            <span aria-hidden>x</span>
          </Link>
        ))}
          {(activeFilters.length > 0 || filters.q) ? (
            <Link
              href={`/pipeline?${new URLSearchParams({ pipeline: pipeline.id, ...(tab !== "board" ? { tab } : {}) }).toString()}`}
              className="pb-2 text-[0.6875rem] text-accent hover:underline"
            >
              Clear all
            </Link>
          ) : null}
        </CardBody>
      </SurfaceCard>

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
              ]}
            />
          )}
          sort={sort}
          sortBasePath="/pipeline"
          sortParams={sortParams}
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
        onClose={() => {
          setCreateOpen(false);
          setCreateStage(null);
        }}
        pipelineId={pipeline.id}
        stages={openStages}
        currency={currency}
        initialStageId={createStage ?? undefined}
        fields={fieldsWithValues(dealFields, undefined)}
      />

      <OpportunityDialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        pipelineId={pipeline.id}
        stages={openStages}
        currency={currency}
        key={editing?.id ?? "edit"}
        opportunity={editing}
        fields={editing ? fieldsWithValues(dealFields, dealFieldValues[editing.id]) : []}
        followUp={editing && cards.filter(card => card.id === editing.id).map(card =>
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
  drag,
}: {
  card: OpportunityCard;
  members: Array<{ id: string; label: string }>;
  onEdit: () => void;
  onCloseLead?: (dialog: LeadCloseDialog) => void;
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
