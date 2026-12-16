"use client";

import { Search, X } from "lucide-react";
import Link from "next/link";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Dialog } from "@astryxdesign/core/Dialog";
import { searchRecordsAction } from "@/app/(client)/search-actions";
import {
  RECORD_SEARCH_DEBOUNCE_MS,
  RECORD_SEARCH_EMPTY,
  RECORD_SEARCH_FAILED,
  RECORD_SEARCH_LOADING,
  RECORD_SEARCH_MAX_QUERY,
  RECORD_SEARCH_MIN,
  RECORD_SEARCH_PROMPT,
  RECORD_SEARCH_SHORT,
  type RecordSearchResponse,
} from "@/lib/record-search";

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

/**
 * Owns the one search overlay for the client app, the Ctrl/Cmd+K shortcut,
 * and the top-bar trigger's open function. The shell wraps every client page,
 * so the shortcut works from anywhere in the app.
 */
export function GlobalSearchProvider({ children }: { children: ReactNode }) {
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

  useEffect(() => {
    if (!isOpen) return;
    function onEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setIsOpen(false);
    }
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [isOpen]);

  return (
    <GlobalSearchContext value={{ open }}>
      {children}
      <GlobalSearchDialog open={isOpen} onClose={close} />
    </GlobalSearchContext>
  );
}

function GlobalSearchDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const titleId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<ResultState | undefined>();
  const search = query.trim().slice(0, RECORD_SEARCH_MAX_QUERY);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setResult(undefined);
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
  const data = visible?.response.ok ? visible.response.data : null;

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
      <div className="flex max-h-[75dvh] min-h-0 flex-col">
        <div className="flex items-center gap-2 border-b border-hairline px-4 py-2.5">
          <Search className="size-4 shrink-0 text-muted" aria-hidden />
          <h2 id={titleId} className="sr-only">
            Search records
          </h2>
          <input
            ref={inputRef}
            type="search"
            aria-label="Search records"
            placeholder="Search records"
            autoComplete="off"
            spellCheck={false}
            maxLength={RECORD_SEARCH_MAX_QUERY}
            value={query}
            onChange={(event) => setQuery(event.target.value.slice(0, RECORD_SEARCH_MAX_QUERY))}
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
          {search.length < RECORD_SEARCH_MIN ? (
            <p className="px-4 py-4 text-sm text-muted">
              {query.trim().length === 0 ? RECORD_SEARCH_PROMPT : RECORD_SEARCH_SHORT}
            </p>
          ) : !visible ? (
            <p role="status" className="px-4 py-4 text-sm text-muted">
              {RECORD_SEARCH_LOADING}
            </p>
          ) : !visible.response.ok ? (
            <p role="alert" className="px-4 py-4 text-sm text-danger">
              {visible.response.error}
            </p>
          ) : !data || data.total === 0 ? (
            <p className="px-4 py-4 text-sm text-muted">{RECORD_SEARCH_EMPTY}</p>
          ) : (
            <div className="py-2">
              <p className="px-4 pb-1 text-xs tabular-nums text-muted">
                {data.total} {data.total === 1 ? "match" : "matches"}
              </p>
              {data.groups.map((group) => (
                <section key={group.key} aria-label={group.label} className="py-1">
                  <div className="flex items-baseline justify-between gap-3 px-4 py-1">
                    <h3 className="text-xs font-semibold text-muted">{group.label}</h3>
                    <span className="text-xs tabular-nums text-muted">
                      {group.total > group.items.length
                        ? `${group.items.length} of ${group.total}`
                        : group.total}
                    </span>
                  </div>
                  <ul>
                    {group.items.map((item) => (
                      <li key={item.id}>
                        <Link
                          href={item.href}
                          onClick={onClose}
                          className="flex min-h-11 flex-col justify-center gap-0.5 rounded-control px-4 py-1.5 text-sm text-ink hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"
                        >
                          <span className="truncate font-medium">{item.title}</span>
                          {item.detail ? (
                            <span className="truncate text-xs text-muted">{item.detail}</span>
                          ) : null}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </div>
      </div>
    </Dialog>
  );
}
