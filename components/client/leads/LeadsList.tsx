"use client";

import { Avatar } from "@astryxdesign/core/Avatar";
import { CalendarClock } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { loadLeadsTabAction } from "@/app/(client)/leads/actions";
import { setContactsArchivedAction, setContactsDeletedAction } from "@/app/(client)/bulk/actions";
import { BulkActionBar, type BulkProgress } from "@/components/client/BulkActionBar";
import { LeadRowActions } from "@/components/client/leads/LeadRowActions";
import { FoundLeads } from "@/components/client/leads/FoundLeads";
import { LeadsBand } from "@/components/client/leads/LeadsBand";
import { MarkContactedButton } from "@/components/client/leads/MarkContactedButton";
import { useCachedViews } from "@/components/client/useCachedViews";
import { SelectionProvider, SelectAllCheckbox, SelectRowCheckbox } from "@/components/shared/DataTableSelection";
import { Pagination } from "@/components/shared/Pagination";
import { PlanLimitLine } from "@/components/shared/PlanLimitLine";
import { SearchField } from "@/components/shared/SearchField";
import { useToast } from "@/components/shared/useToast";
import { ViewSwitcher } from "@/components/shared/ViewSwitcher";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody } from "@/components/ui/Card";
import { Select } from "@/components/ui/Input";
import { bulkBatches, bulkCountWord, type BulkAction, type BulkOutcome } from "@/lib/bulk";
import {
  leadSourceHref,
  parseLeadSourcePeriod,
  type LeadSourcePeriod,
} from "@/lib/lead-source-summary";
import type { PlanLimitLineModel } from "@/lib/limits";
import { toastFailed } from "@/lib/toast";
import {
  isLeadSourceKey,
  LEAD_PAGE_SIZE,
  LEAD_TABS,
  LEADS_EMPTY,
  SOURCE_ORDER,
  sourceBucket,
  type LeadsPage,
  type LeadTabKey,
} from "@/lib/db/leads-content";

const TAB_LABELS: Record<LeadTabKey, string> = {
  all: "All",
  waiting: "Waiting for a first reply",
  revisit: "Revisit set",
  not_contacted: "Not contacted",
  found: "Find clients",
};

const GROUP_EMPTY: Record<string, string> = {
  booking: "No lead came from the booking page.",
  message: "No lead came from a message.",
  form: "No lead came from a form.",
  phone: "No lead came from a call.",
  import: "No lead came in from an import.",
  found: "No lead was found on the map yet.",
  hand: "No lead was added by hand.",
};

type LeadListTab = Exclude<LeadTabKey, "found">;
const LIST_TABS: LeadListTab[] = ["all", "waiting", "revisit", "not_contacted"];
const SOURCE_OPTIONS = [
  { value: "", label: "All sources" },
  ...SOURCE_ORDER.map((key) => ({ value: key, label: sourceBucket(key).label })),
];

type LeadsState = {
  tab: LeadTabKey;
  page: number;
  search: string;
  source: string;
  period: LeadSourcePeriod;
};

function leadsKey(state: LeadsState) {
  return `${state.tab}:${state.page}:${encodeURIComponent(state.search)}:${state.source}`;
}

function leadsHref(state: LeadsState) {
  return leadSourceHref({
    period: state.period,
    tab: state.tab,
    page: state.page,
    search: state.search,
    source: state.source,
  });
}

function leadsStateFromSearch(search: string): LeadsState {
  const params = new URLSearchParams(search);
  const requested = params.get("tab");
  const tab = LEAD_TABS.find((value) => value === requested) ?? "all";
  const parsed = Number.parseInt(params.get("page") ?? "1", 10);
  const page = Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, 1_000_000) : 1;
  const searchText = (params.get("q") ?? "").slice(0, 80);
  const requestedSource = params.get("source") ?? "";
  const source = isLeadSourceKey(requestedSource) ? requestedSource : "";
  return { tab, page, search: searchText, source, period: parseLeadSourcePeriod(params.get("period")) };
}

export function LeadsList({
  initialTab,
  initialPage,
  initialSearch = "",
  initialSource = "",
  initialPeriod,
  initialData,
  limitLine = null,
  searchLine = null,
  rowLine = null,
}: {
  initialTab: LeadTabKey;
  initialPage: number;
  initialSearch?: string;
  initialSource?: string;
  initialPeriod: LeadSourcePeriod;
  initialData: LeadsPage;
  limitLine?: PlanLimitLineModel | null;
  searchLine?: PlanLimitLineModel | null;
  rowLine?: PlanLimitLineModel | null;
}) {
  const toast = useToast();
  const initialState: LeadsState = {
    tab: initialTab,
    page: initialPage,
    search: initialSearch,
    source: initialSource,
    period: initialPeriod,
  };
  const [state, setState] = useState<LeadsState>(initialState);
  const stateRef = useRef(state);
  const [searchText, setSearchText] = useState(initialSearch);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { data, loading, error, select, prefetch, retry, update } = useCachedViews<LeadsPage>({
    initialKey: leadsKey(initialState),
    initialData,
    load: async (key) => {
      const [tab, pageText, searchText = "", source = ""] = key.split(":");
      if (tab === "found") return { ok: true, data: initialData };
      return loadLeadsTabAction({
        tab: tab as LeadListTab,
        page: Math.max(1, Number.parseInt(pageText ?? "1", 10) || 1),
        search: decodeURIComponent(searchText),
        source,
      });
    },
    fallbackError: "Leads could not load. Try again.",
  });

  function hideFromCachedViews(ids: string[]) {
    const idSet = new Set(ids);
    return update((current, key) => {
      let removed = 0;
      const groups = current.groups
        .map((group) => {
          const rows = group.rows.filter((row) => !idSet.has(row.id));
          const count = group.rows.length - rows.length;
          removed += count;
          return count > 0 ? { ...group, rows, count: Math.max(0, group.count - count) } : group;
        })
        .filter((group) => group.rows.length > 0);
      if (removed === 0) return current;
      const tab = key.split(":")[0] as keyof LeadsPage["tabs"];
      const tabs = { ...current.tabs };
      tabs.all = Math.max(0, tabs.all - removed);
      if (tab !== "all" && tab in tabs) tabs[tab] = Math.max(0, tabs[tab] - removed);
      return { ...current, groups, tabs };
    });
  }

  async function runLeadAction(
    action: BulkAction,
    ids: string[],
    onProgress?: (progress: BulkProgress) => void,
  ): Promise<BulkOutcome> {
    let changed = 0;
    let refused = 0;
    let processed = 0;
    let error: string | null = null;

    for (const batch of bulkBatches(ids)) {
      onProgress?.({ action, done: processed, total: ids.length });
      const rollback = hideFromCachedViews(batch);
      let result: BulkOutcome;
      try {
        result =
          action === "archive"
            ? await setContactsArchivedAction({ ids: batch, archived: true })
            : await setContactsDeletedAction({ ids: batch, deleted: true });
      } catch {
        rollback();
        error = "The leads could not be changed. Try again.";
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
      processed += batch.length;
    }

    const total = ids.length;
    const outcome: BulkOutcome = {
      error,
      changed,
      refused: error ? Math.max(refused, total - changed) : refused,
    };
    if (error) {
      toast.show(
        toastFailed(
          action === "archive" ? "archive the leads" : "remove the leads",
          error,
        ),
      );
    } else if (changed > 0 && refused === 0) {
      const countText = `${changed} ${bulkCountWord("lead", changed)}`;
      toast.success(
        action === "archive" ? "Leads archived" : "Leads removed",
        action === "archive"
          ? `${countText} archived.`
          : `${countText} moved to the bin for 30 days.`,
      );
    } else if (refused > 0) {
      toast.show({
        type: "warning",
        title: "Some leads were not changed",
        message: `${refused} ${bulkCountWord("lead", refused)} could not be changed.`,
      });
    }
    return outcome;
  }

  const applyState = useCallback(
    (next: LeadsState, history: "push" | "replace" | "none") => {
      const previousKey = leadsKey(stateRef.current);
      const nextKey = leadsKey(next);
      stateRef.current = next;
      setState(next);
      if (next.tab !== "found" && nextKey !== previousKey) select(nextKey);
      if (history === "push") {
        window.history.pushState(window.history.state, "", leadsHref(next));
      } else if (history === "replace") {
        window.history.replaceState(window.history.state, "", leadsHref(next));
      }
    },
    [select],
  );

  useEffect(() => {
    function onPopState() {
      applyState(leadsStateFromSearch(window.location.search), "none");
    }
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [applyState]);

  useEffect(() => {
    setSearchText(state.search);
  }, [state.search]);

  useEffect(() => {
    if (stateRef.current.period === initialPeriod) return;
    const next = { ...stateRef.current, period: initialPeriod };
    stateRef.current = next;
    setState(next);
  }, [initialPeriod]);

  useEffect(
    () => () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    },
    [],
  );

  function changeSearch(value: string) {
    setSearchText(value);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    const commit = () => {
      searchTimer.current = null;
      applyState({ ...stateRef.current, search: value.trim(), page: 1 }, "replace");
    };
    if (!value.trim()) {
      commit();
      return;
    }
    searchTimer.current = setTimeout(commit, 250);
  }

  function changeSource(value: string) {
    if (searchTimer.current) {
      clearTimeout(searchTimer.current);
      searchTimer.current = null;
    }
    applyState(
      { ...stateRef.current, source: value, search: searchText.trim(), page: 1 },
      "replace",
    );
  }

  useEffect(() => {
    if (state.tab === "found") return;
    const index = LIST_TABS.indexOf(state.tab);
    for (const offset of [-1, 1]) {
      const adjacent = LIST_TABS[index + offset];
      if (adjacent) prefetch(leadsKey({ ...state, tab: adjacent, page: 1 }));
    }
    const pages = Math.ceil(data.total / LEAD_PAGE_SIZE);
    if (state.page < pages) prefetch(leadsKey({ ...state, page: state.page + 1 }));
  }, [state, data, prefetch]);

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
    if (url.pathname !== "/leads") return;
    event.preventDefault();
    event.stopPropagation();
    applyState(leadsStateFromSearch(url.search), "push");
  }

  const hasSearch = state.search.trim().length > 0;
  const hasSource = Boolean(state.source);
  const empty = hasSearch
    ? LEADS_EMPTY.search
    : hasSource
      ? LEADS_EMPTY.source
      : state.tab === "waiting"
        ? LEADS_EMPTY.waiting
        : state.tab === "revisit"
          ? LEADS_EMPTY.revisit
          : state.tab === "not_contacted"
            ? LEADS_EMPTY.notContacted
            : LEADS_EMPTY.page;
  const pages =
    state.tab === "found" ? 0 : Math.ceil(data.total / LEAD_PAGE_SIZE);
  const visibleIds =
    state.tab === "found" ? [] : data.groups.flatMap((group) => group.rows.map((row) => row.id));

  return (
    <SelectionProvider ids={visibleIds} itemName="leads">
    <div onClickCapture={onSamePageClick}>
      {state.tab === "found" ? (
        <FoundLeads searchLine={searchLine} rowLine={rowLine} />
      ) : (
        <>
          <LeadsBand band={data.band} />
          {loading ? (
            <p role="status" aria-live="polite" className="mb-2 text-xs text-muted">
              Loading…
            </p>
          ) : null}
          {error ? (
            <p role="alert" className="mb-2 flex flex-wrap items-center gap-2 text-xs text-danger">
              <span>{error}</span>
              <button type="button" onClick={retry} className="text-accent hover:underline">
                Try again
              </button>
            </p>
          ) : null}
          <Card className="@container">
            <h2 className="sr-only">Leads</h2>
            <CardBody flush>
              <header className="space-y-3 border-b border-hairline p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <ViewSwitcher
                    label="Lead views"
                    items={LEAD_TABS.map((value) => ({
                      value,
                      href: leadsHref({ ...state, tab: value, page: 1 }),
                      label: `${TAB_LABELS[value]} (${data.tabs[value]})`,
                      isActive: state.tab === value,
                    }))}
                  />
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                    <SelectAllCheckbox />
                    <span>Select all</span>
                    <span className="hidden @sm:inline">· Grouped by source</span>
                  </div>
                </div>
                <div className="grid gap-3 @sm:grid-cols-[minmax(0,1fr)_14rem]">
                  <SearchField
                    label="Search leads"
                    showLabel
                    value={searchText}
                    onChange={changeSearch}
                    placeholder="Lead name, email or phone"
                    className="min-w-0"
                  />
                  <Select
                    label="Source"
                    value={state.source}
                    options={SOURCE_OPTIONS}
                    onChange={changeSource}
                    className="min-w-0"
                  />
                </div>
              </header>

              {limitLine ? (
                <div className="border-b border-hairline px-4 py-2">
                  <PlanLimitLine line={limitLine} />
                </div>
              ) : null}

              <BulkActionBar
                noun="lead"
                onRun={(action, ids, onProgress) => runLeadAction(action, ids, onProgress)}
              />

              {data.groups.length === 0 ? (
                <p className="p-4 text-sm text-muted">{empty}</p>
              ) : (
                <>
                  {data.groups.map((group) => (
                    <section key={group.key} aria-label={group.label}>
                      <header className="flex flex-wrap items-baseline justify-between gap-x-3 border-b border-hairline bg-raised px-4 py-2">
                        <h3 className="text-sm font-semibold text-ink">{group.label}</h3>
                        <p className="text-xs tabular-nums text-muted">
                          {group.count} {group.count === 1 ? "lead" : "leads"}
                        </p>
                      </header>
                      {group.rows.length === 0 ? (
                        <p className="px-4 py-3 text-sm text-muted">
                          {GROUP_EMPTY[group.key] ?? LEADS_EMPTY.all}
                        </p>
                      ) : (
                        <ul className="divide-y divide-hairline">
                          {group.rows.map((row) => (
                            <li key={row.id} className="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-raised">
                              <SelectRowCheckbox id={row.id} label={row.name} />
                              <Avatar name={row.name} alt="" size="sm" tooltip={false} />
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                  <Link
                                    href={row.href}
                                    className="touch-target inline-flex min-h-11 items-center wrap-anywhere text-sm font-semibold text-ink underline-offset-2 hover:underline"
                                  >
                                    {row.name}
                                  </Link>
                                  {row.company ? (
                                    <span className="wrap-anywhere text-xs text-muted">{row.company}</span>
                                  ) : null}
                                  {row.waiting ? <Badge tone="warn">Waiting for a reply</Badge> : null}
                                  <span className="text-xs text-muted">
                                    Last touch {row.lastTouchWords}
                                  </span>
                                </div>
                                <p className="text-xs text-muted">
                                  {row.sourceLabel} · Added {row.addedWords}
                                </p>
                                {row.contactHref ? (
                                  <Link
                                    href={row.contactHref}
                                    className="touch-target inline-flex min-h-11 items-center text-xs font-medium text-accent hover:underline"
                                  >
                                    View contact
                                  </Link>
                                ) : null}
                                {row.note ? <p className="line-clamp-2 text-xs wrap-anywhere text-muted">{row.note}</p> : null}
                                {row.revisitWords ? (
                                  <p className="flex items-center gap-1.5 text-xs font-medium text-ink"><CalendarClock className="size-3.5" aria-hidden />{row.revisitWords}</p>
                                ) : null}
                              </div>
                              {row.waiting ? (
                                <MarkContactedButton leadId={row.id} name={row.name} />
                              ) : null}
                              <LeadRowActions
                                lead={row}
                                onArchive={async () => {
                                  await runLeadAction("archive", [row.id]);
                                }}
                                onRemove={async () => {
                                  await runLeadAction("remove", [row.id]);
                                }}
                              />
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>
                  ))}
                </>
              )}
            </CardBody>
          </Card>
          {pages > 1 && (
            <footer className="mt-3 flex justify-center text-xs">
              <Pagination page={state.page} pages={pages} href={(target) => leadsHref({ ...state, page: target })} />
            </footer>
          )}
        </>
      )}
    </div>
    </SelectionProvider>
  );
}
