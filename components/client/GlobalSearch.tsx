"use client";

import { ArrowRight, Search, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { Dialog } from "@astryxdesign/core/Dialog";
import { searchRecordsAction } from "@/app/(client)/search-actions";
import {
  RECORD_SEARCH_DEBOUNCE_MS,
  RECORD_SEARCH_FAILED,
  RECORD_SEARCH_LOADING,
  RECORD_SEARCH_MAX_QUERY,
  RECORD_SEARCH_MIN,
  RECORD_SEARCH_PLACEHOLDER,
  RECORD_SEARCH_PROMPT,
  recordGroupTitle,
  recordSearchEmpty,
  recordSeeAllLabel,
  type RecordSearchResponse,
} from "@/lib/record-search";
import {
  filterSearchCommands,
  searchActionCommands,
  searchPageCommands,
  searchPaletteKey,
  type SearchPaletteItem,
  type SearchRouteChoice,
} from "@/lib/search-commands";

type GlobalSearchValue = { open: () => void };

const GlobalSearchContext = createContext<GlobalSearchValue | null>(null);

/** Used by the top bar; the admin shell has no provider and renders no button. */
export function useGlobalSearch(): GlobalSearchValue | null {
  return useContext(GlobalSearchContext);
}

type ResultState = {
  query: string;
  response: RecordSearchResponse;
};

type PaletteRow = SearchPaletteItem & {
  money?: string | null;
  kind?: string;
  status?: string | null;
  isSeeAll?: boolean;
};

type PaletteSection = {
  key: string;
  label: string;
  total: number;
  shown: number;
  items: PaletteRow[];
  notice?: string | null;
};

/** Owns the one search overlay for the client app and the Ctrl/Cmd+K shortcut. */
export function GlobalSearchProvider({
  routes,
  canWrite = false,
  canWriteContacts = false,
  showMoney = true,
  children,
}: {
  routes: readonly SearchRouteChoice[];
  canWrite?: boolean;
  canWriteContacts?: boolean;
  showMoney?: boolean;
  children: ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const open = useCallback(() => setIsOpen(true), []);
  const close = useCallback(() => setIsOpen(false), []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.repeat || event.altKey) return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setIsOpen(true);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <GlobalSearchContext value={{ open }}>
      {children}
      <GlobalSearchDialog
        open={isOpen}
        onClose={close}
        routes={routes}
        canWrite={canWrite}
        canWriteContacts={canWriteContacts}
        showMoney={showMoney}
      />
    </GlobalSearchContext>
  );
}

function GlobalSearchDialog({
  open,
  onClose,
  routes,
  canWrite,
  canWriteContacts,
  showMoney,
}: {
  open: boolean;
  onClose: () => void;
  routes: readonly SearchRouteChoice[];
  canWrite: boolean;
  canWriteContacts: boolean;
  showMoney: boolean;
}) {
  const router = useRouter();
  const titleId = useId();
  const listboxId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<ResultState | undefined>();
  const [highlighted, setHighlighted] = useState(0);
  const search = query.trim().slice(0, RECORD_SEARCH_MAX_QUERY);

  const allPages = useMemo(() => searchPageCommands(routes, { showMoney }), [routes, showMoney]);
  const allActions = useMemo(
    () =>
      searchActionCommands({
        routes,
        canWrite,
        canWriteContacts,
      }),
    [routes, canWrite, canWriteContacts],
  );
  const actions = useMemo(
    () => filterSearchCommands(allActions, search),
    [allActions, search],
  );
  const pages = useMemo(() => filterSearchCommands(allPages, search), [allPages, search]);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setResult(undefined);
    setHighlighted(0);
    const frame = window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (search.length < RECORD_SEARCH_MIN) {
      setResult(undefined);
      return;
    }
    let active = true;
    const timer = window.setTimeout(async () => {
      try {
        const response = await searchRecordsAction(search);
        if (active) setResult({ query: search, response });
      } catch {
        if (active) {
          setResult({ query: search, response: { ok: false, error: RECORD_SEARCH_FAILED } });
        }
      }
    }, RECORD_SEARCH_DEBOUNCE_MS);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [open, search]);

  const visible = result?.query === search ? result : undefined;
  const recordData = visible?.response.ok ? visible.response.data : null;
  const recordError = visible && !visible.response.ok ? visible.response.error : null;
  const recordsLoading = search.length >= RECORD_SEARCH_MIN && !visible;

  const showPrompt = search.length < RECORD_SEARCH_MIN;
  const sections: PaletteSection[] = [];
  if (!showPrompt && actions.length > 0) {
    sections.push({
      key: "actions",
      label: "Quick actions",
      total: actions.length,
      shown: actions.length,
      items: actions,
    });
  }
  if (!showPrompt && pages.length > 0) {
    sections.push({
      key: "pages",
      label: "Pages",
      total: pages.length,
      shown: pages.length,
      items: pages,
    });
  }
  if (!showPrompt && recordData) {
    for (const group of recordData.groups) {
      const rows: PaletteRow[] = group.items.map((item) => ({
        id: `record:${group.key}:${item.id}`,
        label: item.title,
        kind: item.kind,
        status: item.status ?? null,
        detail: item.detail ?? undefined,
        money: item.money,
        href: item.href,
        keywords: [],
      }));
      // The full filtered list sits under the five results, as one more press.
      rows.push({
        id: `see-all:${group.key}`,
        label: recordSeeAllLabel(group.label),
        href: group.seeAllHref,
        keywords: [],
        isSeeAll: true,
      });
      sections.push({
        key: `records:${group.key}`,
        label: group.label,
        total: group.total,
        shown: group.items.length,
        items: rows,
        notice: group.notice ?? null,
      });
    }
  }

  const ordered: Array<PaletteRow & { optionIndex: number }> = [];
  const indexedSections = sections.map((section) => ({
    ...section,
    items: section.items.map((item) => {
      const optionIndex = ordered.length;
      ordered.push({ ...item, optionIndex });
      return { ...item, optionIndex };
    }),
  }));

  const activeIndex =
    ordered.length === 0 ? -1 : Math.min(Math.max(highlighted, 0), ordered.length - 1);
  const activeItem = activeIndex >= 0 ? ordered[activeIndex] : undefined;
  const activeOptionId = activeIndex >= 0 ? `${listboxId}-option-${activeIndex}` : undefined;
  const emptyResult =
    !showPrompt &&
    actions.length === 0 &&
    pages.length === 0 &&
    !recordData?.groups.length &&
    !recordsLoading &&
    !recordError;

  useEffect(() => {
    if (!open || activeIndex < 0) return;
    document.getElementById(`${listboxId}-option-${activeIndex}`)?.scrollIntoView({
      block: "nearest",
    });
  }, [open, activeIndex, listboxId, search, ordered.length]);

  function runItem(item: SearchPaletteItem | undefined) {
    if (!item) return;
    onClose();
    router.push(item.href);
  }

  function onDialogKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.target !== inputRef.current) return;
    if (event.nativeEvent.isComposing) return;
    const outcome = searchPaletteKey(event.key, activeIndex, ordered.length);
    if (outcome.type === "move") {
      event.preventDefault();
      setHighlighted(outcome.index);
    } else if (outcome.type === "run") {
      event.preventDefault();
      runItem(ordered[outcome.index]);
    } else if (outcome.type === "close") {
      event.preventDefault();
      onClose();
    }
  }

  return (
    <Dialog
      isOpen={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
      purpose="form"
      width="min(40rem, calc(100vw - 2rem))"
      padding={0}
      aria-labelledby={titleId}
      style={{ position: "fixed", inset: 0, height: "fit-content", margin: "auto" }}
      onClick={(event) => event.stopPropagation()}
    >
      <div className="flex max-h-[75dvh] min-h-0 flex-col" onKeyDown={onDialogKeyDown}>
        <div className="flex items-center gap-2 border-b border-hairline px-4 py-2.5">
          <Search className="size-4 shrink-0 text-muted" aria-hidden />
          <h2 id={titleId} className="sr-only">
            Search
          </h2>
          <input
            ref={inputRef}
            type="search"
            role="combobox"
            aria-label={RECORD_SEARCH_PLACEHOLDER}
            aria-expanded="true"
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-activedescendant={activeOptionId}
            placeholder={RECORD_SEARCH_PLACEHOLDER}
            autoComplete="off"
            spellCheck={false}
            maxLength={RECORD_SEARCH_MAX_QUERY}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value.slice(0, RECORD_SEARCH_MAX_QUERY));
              setHighlighted(0);
            }}
            className="min-h-11 min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
          />
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-control border border-hairline text-muted hover:bg-surface hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {recordsLoading || recordError || emptyResult ? (
            <div className="px-4 py-3">
              {recordsLoading ? (
                <p role="status" className="text-sm text-muted">
                  {RECORD_SEARCH_LOADING}
                </p>
              ) : null}
              {recordError ? (
                <p role="alert" className="text-sm text-danger">
                  {recordError}
                </p>
              ) : null}
              {emptyResult && !showPrompt ? (
                <p className="text-sm text-muted">{recordSearchEmpty(search)}</p>
              ) : null}
              {showPrompt ? (
                <p className="text-sm text-muted">{RECORD_SEARCH_PROMPT}</p>
              ) : null}
            </div>
          ) : null}

          {ordered.length > 0 ? (
            <div id={listboxId} role="listbox" aria-label="Search results" className="py-2">
              {indexedSections.map((section) => (
                <section key={section.key} aria-label={section.label} className="py-1">
                  <div className="flex items-baseline justify-between gap-3 px-4 py-1">
                    <h3 className="text-xs font-semibold text-muted">
                      {section.key.startsWith("records:")
                        ? recordGroupTitle(section.label, section.total)
                        : section.label}
                    </h3>
                    {section.key.startsWith("records:") ? null : (
                      <span className="text-xs tabular-nums text-muted">
                        {section.shown < section.total
                          ? `${section.shown} of ${section.total}`
                          : section.total}
                      </span>
                    )}
                  </div>
                  <ul>
                    {section.items.map((item) => (
                      <li key={item.id}>
                        <Link
                          href={item.href}
                          id={`${listboxId}-option-${item.optionIndex}`}
                          role="option"
                          aria-selected={item.optionIndex === activeIndex}
                          tabIndex={-1}
                          onClick={onClose}
                          onMouseEnter={() => setHighlighted(item.optionIndex)}
                          className={`flex min-h-11 items-center gap-3 rounded-control px-4 py-1.5 text-sm text-ink ${
                            item.optionIndex === activeIndex ? "bg-surface" : ""
                          } focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent`}
                        >
                          <span className="flex min-w-0 flex-1 flex-col justify-center gap-0.5">
                            <span
                              className={
                                item.isSeeAll
                                  ? "truncate font-medium text-accent"
                                  : "truncate font-medium"
                              }
                            >
                              {item.label}
                            </span>
                            {item.kind || item.status || item.detail ? (
                              <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted">
                                {item.kind ? (
                                  <span className="shrink-0 rounded-control border border-hairline px-1.5 py-0.5 leading-4">
                                    {item.kind}
                                  </span>
                                ) : null}
                                {item.status ? (
                                  <span className="shrink-0 rounded-control border border-hairline px-1.5 py-0.5 leading-4">
                                    {item.status}
                                  </span>
                                ) : null}
                                {item.detail ? (
                                  <span className="truncate">{item.detail}</span>
                                ) : null}
                              </span>
                            ) : null}
                          </span>
                          {item.money ? (
                            <span className="shrink-0 text-sm tabular-nums">{item.money}</span>
                          ) : null}
                          {item.isSeeAll ? (
                            <ArrowRight className="size-3.5 shrink-0 text-accent" aria-hidden />
                          ) : null}
                        </Link>
                      </li>
                    ))}
                  </ul>
                  {section.notice ? (
                    <p className="px-4 py-1 text-xs text-muted">{section.notice}</p>
                  ) : null}
                </section>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </Dialog>
  );
}
