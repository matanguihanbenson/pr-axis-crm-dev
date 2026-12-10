"use client";

import Link from "next/link";
import { FollowUpEditor } from "./FollowUpEditor";
import { useRouter } from "next/navigation";
import { useState, type DragEvent } from "react";
import { Columns3, MessageSquare, Plus, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Select } from "@/components/ui/Input";
import { Card as SurfaceCard, CardBody } from "@/components/ui/Card";
import { DataTable, type Column, type SortState, type TableParams } from "@/components/shared/DataTable";
import { EmptyState } from "@/components/shared/EmptyState";
import { LiveSearchField } from "@/components/shared/LiveSearchField";
import { useFilterUrl } from "@/components/shared/useFilterUrl";
import { ViewSwitcher } from "@/components/shared/ViewSwitcher";
import { useOptimisticMutation } from "@/components/shared/useOptimisticMutation";
import { useToast } from "@/components/shared/useToast";
import { OpportunityDialog, type ContactOption } from "./OpportunityDialog";
import { ManagePipelinesDialog } from "./ManagePipelinesDialog";
import { moveOpportunityAction, setOpportunityArchivedAction } from "@/app/(client)/pipeline/actions";
import type { Company, OpportunityCard, Pipeline, PipelineStage } from "@/lib/db/types";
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

const FLAGS: Array<[keyof Pick<OpportunityCard["contact"], "replied" | "booked" | "no_show" | "job_done" | "review_left">, string, "ok" | "warn" | "danger"]> = [
  ["replied", "Replied", "ok"],
  ["booked", "Booked", "ok"],
  ["no_show", "No-show", "danger"],
  ["job_done", "Job done", "ok"],
  ["review_left", "Review left", "ok"],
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
  contacts,
  companies,
  currency,
  canManage,
  tab,
  filters,
  stageTotals,
  maxPipelines,
  stagesByPipeline,
  allTags,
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
  contacts: ContactOption[];
  companies: Company[];
  currency: string | null;
  canManage: boolean;
  tab: "board" | "list" | "archived";
  filters: PipelineFilters;
  stageTotals: Record<string, number>;
  maxPipelines: number;
  stagesByPipeline: Record<string, PipelineStage[]>;
  allTags: string[];
  sort: SortState;
  sortParams: TableParams;
}) {
  const router = useRouter();
  const toast = useToast();
  const [createStage, setCreateStage] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const [editing, setEditing] = useState<OpportunityCard | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  // A phone shows the search field and one Filters button, so the board starts
  // near the top of the screen instead of below four selects.
  const [showFilters, setShowFilters] = useState(false);
  const push = useFilterUrl();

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

  const columns: Column<OpportunityCard>[] = [
    {
      key: "title",
      header: "Opportunity",
      sortValue: (card) => card.title.toLowerCase(),
      render: (card) => (
        <button
          type="button"
          onClick={() => setEditing(card)}
          className="text-left font-medium text-ink underline-offset-2 hover:underline"
        >
          {card.title}
        </button>
      ),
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
            { value: "archived", label: "Archived" },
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
            {tab !== "archived" ? (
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
            ) : null}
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
        boardCards.length === 0 ? (
          <EmptyState
            headingLevel={2}
            icon={Columns3}
            title="No opportunities here"
            description="Create one, or clear the filters, and it appears in the stage you choose."
            action={
              <Button variant="primary" onClick={() => setCreateOpen(true)}>
                Create opportunity
              </Button>
            }
          />
        ) : (
          <div className={cn("hidden gap-3 md:flex", isPending && "opacity-70")}>
            {stages.map((stage) => {
              const column = boardCards
                .filter((card) => card.stage_id === stage.id)
                .sort((a, b) => a.position - b.position);
              const total = stageTotals[stage.id] ?? 0;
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
                      <p className="truncate text-xs font-medium text-ink">{stage.name}</p>
                      <span className="text-[0.6875rem] tabular-nums text-muted">{column.length}</span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between gap-2">
                      <p className="text-[0.6875rem] tabular-nums text-muted">
                        {total > 0 && currency ? formatMoney(total, currency) : "No value"}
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
                      <p className="px-1 py-4 text-xs text-muted">No cards in this stage.</p>
                    ) : (
                      column.map((card) => (
                        <Card
                          key={card.id}
                          card={card}
                          onOpen={() => setEditing(card)}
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

      {tab === "board" ? (
        <div className="space-y-5 md:hidden">
          {stages.map((stage) => {
            const column = boardCards
              .filter((card) => card.stage_id === stage.id)
              .sort((a, b) => a.position - b.position);
            return (
              <section key={stage.id}>
                <div className="mb-2 flex items-center justify-between">
                  <h2 className="text-sm font-medium text-ink">{stage.name}</h2>
                  <span className="text-xs tabular-nums text-muted">{column.length}</span>
                </div>
                {column.length === 0 ? (
                  <p className="rounded-control border border-dashed border-hairline px-3 py-3 text-xs text-muted">
                    No cards in this stage.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {column.map((card) => (
                      <Card key={card.id} card={card} onOpen={() => setEditing(card)} />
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

      {tab === "archived" ? (
        boardCards.length === 0 ? (
          <EmptyState
            headingLevel={2}
            icon={Columns3}
            title="Nothing archived"
            description="Archived opportunities leave the board and wait here until they are restored."
          />
        ) : (
          <ul className="space-y-2">
            {boardCards.map((card) => (
              <li
                key={card.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-hairline bg-surface px-3 py-2"
              >
                <div className="min-w-0">
                  <button type="button" onClick={() => setEditing(card)} className="text-left text-sm text-ink hover:underline">
                    {card.title}
                  </button>
                  <p className="text-[0.6875rem] text-muted">
                    {stages.find((stage) => stage.id === card.stage_id)?.name ?? "Stage removed"} ·
                    archived {card.archived_at ? formatDate(card.archived_at) : ""}
                  </p>
                </div>
                <Button
                  size="sm"
                  onClick={async () => {
                    const result = await setOpportunityArchivedAction(card.id, false);
                    if (result.error) toast.show(toastNotSaved(() => setOpportunityArchivedAction(card.id, false)));
                    else {
                      toast.success("Opportunity restored", `${card.title} is back on the board.`);
                      router.refresh();
                    }
                  }}
                >
                  Restore
                </Button>
              </li>
            ))}
          </ul>
        )
      ) : null}

      <OpportunityDialog
        open={createOpen}
        onClose={() => {
          setCreateOpen(false);
          setCreateStage(null);
        }}
        pipelineId={pipeline.id}
        stages={stages}
        currency={currency}
        contacts={contacts}
        companies={companies}
        initialStageId={createStage ?? undefined}
      />

      <OpportunityDialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        pipelineId={pipeline.id}
        stages={stages}
        currency={currency}
        contacts={contacts}
        companies={companies}
        key={editing?.id ?? "edit"}
        opportunity={editing}
        followUp={editing && !editing.archived_at && cards.filter(card => card.id === editing.id).map(card =>
          <FollowUpEditor key={card.updated_at} opportunity={card} members={members} userId={userId} />
        )}
      />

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
  onOpen,
  drag,
}: {
  card: OpportunityCard;
  onOpen: () => void;
  drag?: { onStart: () => void; onEnd: () => void };
}) {
  const shownTags = card.tags.slice(0, 3);
  const extraTags = card.tags.length - shownTags.length;
  const date = card.expected_close_date
    ? formatDate(card.expected_close_date)
    : card.next_appointment
      ? formatDate(card.next_appointment)
      : formatRelative(card.contact.last_activity_at);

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
      <button type="button" onClick={onOpen} className="block w-full text-left text-sm font-medium text-ink hover:underline">
        {card.title}
      </button>
      <p className="mt-0.5 truncate text-[0.6875rem] text-muted">
        {card.next_action && `${card.next_action} · ${card.action_due}`}
      </p>
      <p className="mt-0.5 truncate text-[0.6875rem] text-muted">
        {card.contact.company ? `${card.contact.company.name} · ${card.contact.name}` : card.contact.name}
      </p>

      {shownTags.length > 0 ? (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {shownTags.map((tag) => (
            <Badge key={tag}>{tag}</Badge>
          ))}
          {extraTags > 0 ? <Badge>+{extraTags}</Badge> : null}
        </div>
      ) : null}

      {card.value_amount != null ? (
        <p className="mt-1.5 text-xs font-medium tabular-nums text-ink">
          {formatMoney(card.value_amount, card.value_currency_code)}
        </p>
      ) : null}

      <div className="mt-1.5 flex flex-wrap items-center gap-1">
        <Badge>{sourceLabel(card.contact.source)}</Badge>
        {FLAGS.filter(([flag]) => card.contact[flag]).map(([flag, label, tone]) => (
          <Badge key={flag} tone={tone}>
            {label}
          </Badge>
        ))}
      </div>

      {card.contact.phone ? (
        <p className="mt-1 truncate text-[0.6875rem] text-muted">{card.contact.phone}</p>
      ) : null}

      <div className="mt-1 flex items-center justify-between gap-2 text-[0.6875rem] text-muted">
        <span>{date}</span>
        {card.message_count > 0 ? (
          <span className="inline-flex items-center gap-1">
            <MessageSquare className="size-3" aria-hidden />
            {card.message_count}
          </span>
        ) : null}
      </div>
    </article>
  );
}
