"use client";

import { Avatar } from "@astryxdesign/core/Avatar";
import Link from "next/link";
import { RotateCcw } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { loadArchivedContactsPageAction } from "@/app/(client)/contacts/archived/actions";
import { setContactsArchivedAction } from "@/app/(client)/bulk/actions";
import { useCachedViews } from "@/components/client/useCachedViews";
import { ContactMethods } from "@/components/shared/ContactMethods";
import { DataTable, parseSort, type Column, type SortState, type TableParams } from "@/components/shared/DataTable";
import { SelectionProvider, useSelection } from "@/components/shared/DataTableSelection";
import { Pagination } from "@/components/shared/Pagination";
import { SearchField } from "@/components/shared/SearchField";
import { useToast } from "@/components/shared/useToast";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { bulkBatches, bulkCountWord, type BulkOutcome } from "@/lib/bulk";
import {
  CONTACTS_PAGE_SIZE,
  type ArchivedContactsQuery,
  type ContactsListData,
} from "@/lib/contacts-list";
import type { Contact } from "@/lib/db/types";
import { listCountLine } from "@/lib/list-count";
import { formatDate } from "@/lib/utils/format";

type ArchivedSort = NonNullable<SortState>;

const DEFAULT_SORT: ArchivedSort = { key: "activity", direction: "desc" };

type ArchivedView = {
  q: string;
  page: number;
  sort: ArchivedSort;
};

function archivedKey(view: Pick<ArchivedView, "q" | "page">) {
  return JSON.stringify({ q: view.q, page: view.page });
}

function archivedHref(view: ArchivedView) {
  const params = new URLSearchParams();
  if (view.q) params.set("q", view.q);
  if (view.sort.key !== DEFAULT_SORT.key || view.sort.direction !== DEFAULT_SORT.direction) {
    params.set("sort", view.sort.key);
    params.set("dir", view.sort.direction);
  }
  if (view.page > 1) params.set("page", String(view.page));
  const text = params.toString();
  return text ? `/contacts/archived?${text}` : "/contacts/archived";
}

function archivedViewFromSearch(search: string | URLSearchParams): ArchivedView {
  const params = typeof search === "string" ? new URLSearchParams(search) : search;
  const page = Number.parseInt(params.get("page") ?? "1", 10);
  return {
    q: params.get("q") ?? "",
    page: Number.isFinite(page) && page > 0 ? Math.min(page, 1_000_000) : 1,
    sort:
      parseSort(
        { sort: params.get("sort") ?? undefined, dir: params.get("dir") ?? undefined },
        DEFAULT_SORT,
      ) ?? DEFAULT_SORT,
  };
}

export function ArchivedContactsBrowser({
  companies,
  timeZone,
  initial,
}: {
  companies: { id: string; name: string }[];
  timeZone: string;
  initial: {
    rows: Contact[];
    total: number;
    allTotal: number;
    q: string;
    page: number;
    sort: SortState;
  };
}) {
  const toast = useToast();
  const initialView: ArchivedView = {
    q: initial.q,
    page: initial.page,
    sort: initial.sort ?? DEFAULT_SORT,
  };
  const [view, setView] = useState<ArchivedView>(initialView);
  const viewRef = useRef(view);
  const [searchText, setSearchText] = useState(initial.q);
  const [failure, setFailure] = useState<string | null>(null);
  const [pendingIds, setPendingIds] = useState<ReadonlySet<string>>(new Set());
  const initialData = useMemo<ContactsListData>(
    () => ({ rows: initial.rows, total: initial.total, allTotal: initial.allTotal }),
    [initial.rows, initial.total, initial.allTotal],
  );
  const { data, loading, error, select, prefetch, retry, update } = useCachedViews<ContactsListData>({
    initialKey: archivedKey(initialView),
    initialData,
    load: async (key) => {
      const query = JSON.parse(key) as ArchivedContactsQuery;
      return loadArchivedContactsPageAction(query);
    },
    fallbackError: "Archived contacts could not load. Try again.",
  });

  const companyNames = useMemo(
    () => new Map(companies.map((company) => [company.id, company.name])),
    [companies],
  );

  function hideFromCachedViews(ids: string[]) {
    const idSet = new Set(ids);
    return update((current) => {
      const rows = current.rows.filter((row) => !idSet.has(row.id));
      const removed = current.rows.length - rows.length;
      if (removed === 0) return current;
      return {
        ...current,
        rows,
        total: Math.max(0, current.total - removed),
        allTotal: Math.max(0, current.allTotal - removed),
      };
    });
  }

  async function restore(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    setFailure(null);
    setPendingIds((current) => new Set([...current, ...ids]));
    const loadingId = toast.show({
      type: "loading",
      title: ids.length === 1 ? "Restoring contact..." : "Restoring contacts...",
      duration: null,
    });
    let changed = 0;
    let refused = 0;
    let error: string | null = null;

    try {
      for (const batch of bulkBatches(ids)) {
        const rollback = hideFromCachedViews(batch);
        let result: BulkOutcome;
        try {
          result = await setContactsArchivedAction({ ids: batch, archived: false });
        } catch {
          rollback();
          error = "The contacts could not be restored. Try again.";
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
    } finally {
      if (loadingId) toast.dismiss(loadingId);
      setPendingIds((current) => {
        const next = new Set(current);
        for (const id of ids) next.delete(id);
        return next;
      });
    }

    const total = ids.length;
    if (error) {
      setFailure(
        changed > 0 ? `${changed} of ${total} contacts restored. ${error}` : error,
      );
    } else if (changed > 0 && refused === 0) {
      toast.success("Restored to contacts.");
    } else if (refused > 0) {
      setFailure(`${refused} ${bulkCountWord("contact", refused)} could not be restored.`);
    }
  }

  const applyView = useCallback(
    (next: ArchivedView, history: "push" | "replace" | "none") => {
      const previousKey = archivedKey(viewRef.current);
      const nextKey = archivedKey(next);
      viewRef.current = next;
      setView(next);
      if (nextKey !== previousKey) select(nextKey);
      if (history === "push") {
        window.history.pushState(window.history.state, "", archivedHref(next));
      } else if (history === "replace") {
        window.history.replaceState(window.history.state, "", archivedHref(next));
      }
    },
    [select],
  );

  useEffect(() => {
    const trimmed = searchText.trim();
    if (trimmed === viewRef.current.q) return;
    const timer = window.setTimeout(() => {
      const current = viewRef.current;
      if (trimmed === current.q) return;
      applyView({ ...current, q: trimmed, page: 1 }, "replace");
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchText, applyView]);

  useEffect(() => {
    function onPopState() {
      const next = archivedViewFromSearch(window.location.search);
      setSearchText(next.q);
      applyView(next, "none");
    }
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [applyView]);

  useEffect(() => {
    const pageCount = Math.max(1, Math.ceil(data.total / CONTACTS_PAGE_SIZE));
    if (view.page < pageCount) prefetch(archivedKey({ ...view, page: view.page + 1 }));
    if (view.q) prefetch(archivedKey({ q: "", page: 1 }));
  }, [view, data, prefetch]);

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
    if (url.pathname !== "/contacts/archived") return;
    event.preventDefault();
    event.stopPropagation();
    const next = archivedViewFromSearch(url.searchParams);
    setSearchText(next.q);
    applyView(next, "push");
  }

  function clearSearch() {
    setSearchText("");
    applyView({ ...viewRef.current, q: "", page: 1 }, "replace");
  }

  const columns: Column<Contact>[] = [
    {
      key: "name",
      header: "Name",
      sortValue: (row) => row.name.toLowerCase(),
      render: (row) => (
        <Link
          href={`/contacts/${row.id}`}
          className="inline-flex min-h-11 max-w-full items-center gap-2.5 text-left font-semibold wrap-anywhere text-ink hover:text-accent"
        >
          <Avatar name={row.name} alt="" tooltip={false} size="sm" />
          <span className="min-w-0">{row.name}</span>
        </Link>
      ),
    },
    {
      key: "company",
      header: "Company",
      sortValue: (row) =>
        (row.company_id ? companyNames.get(row.company_id) ?? "" : "").toLowerCase(),
      render: (row) =>
        row.company_id && companyNames.has(row.company_id) ? (
          <Link
            className="inline-flex min-h-11 items-center text-accent hover:underline"
            href={`/companies/${row.company_id}`}
          >
            {companyNames.get(row.company_id)}
          </Link>
        ) : (
          <span className="inline-flex min-h-11 items-center text-muted">No company</span>
        ),
    },
    {
      key: "contact",
      header: "Phone and email",
      render: (row) => <ContactMethods phone={row.phone} email={row.email} touchTargets />,
    },
    {
      key: "tags",
      header: "Tags",
      sortValue: (row) => (row.tags ?? []).join(",").toLowerCase(),
      render: (row) => {
        const tags = row.tags ?? [];
        return tags.length > 0 ? (
          <div className="flex flex-wrap gap-1.5 xl:justify-end">
            {tags.map((tag) => (
              <Badge key={tag} tone="neutral">
                {tag}
              </Badge>
            ))}
          </div>
        ) : (
          <span className="inline-flex min-h-11 items-center text-muted">No tags</span>
        );
      },
    },
    {
      key: "archived",
      header: "Archived",
      sortValue: (row) => row.archived_at ?? "",
      render: (row) => (
        <span className="inline-flex min-h-11 items-center tabular-nums text-muted">
          {formatDate(row.archived_at, timeZone)}
        </span>
      ),
    },
  ];

  const searching = Boolean(view.q.trim());
  const pageCount = Math.max(1, Math.ceil(data.total / CONTACTS_PAGE_SIZE));
  const tableParams: TableParams = {
    q: view.q || undefined,
    page: view.page > 1 ? String(view.page) : undefined,
    ...(view.sort.key !== DEFAULT_SORT.key || view.sort.direction !== DEFAULT_SORT.direction
      ? { sort: view.sort.key, dir: view.sort.direction }
      : {}),
  };

  return (
    <SelectionProvider ids={data.rows.map((row) => row.id)} itemName="archived contacts">
      <div onClickCapture={onSamePageClick}>
        <Card className="@container">
          <CardBody flush className="divide-y divide-hairline">
            <header className="px-4 py-3">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <p role="status" aria-live="polite" className="text-sm font-medium tabular-nums text-ink">
                  {listCountLine({
                    shown: data.total,
                    total: data.allTotal,
                    one: "archived contact",
                    many: "archived contacts",
                  })}
                </p>
              </div>
              <fieldset
                aria-label="Search archived contacts"
                className="grid min-w-0 grid-cols-1 items-end gap-3 @sm:grid-cols-[minmax(0,1fr)_auto]"
              >
                <SearchField
                  label="Search archived contacts"
                  value={searchText}
                  onChange={setSearchText}
                  placeholder="Name, email, phone, or company"
                  showLabel
                  className="min-w-0"
                />
                {searching ? (
                  <button
                    type="button"
                    onClick={clearSearch}
                    className="touch-target inline-flex min-h-11 items-center text-sm text-accent hover:underline"
                  >
                    Clear search
                  </button>
                ) : null}
              </fieldset>
              {loading ? (
                <p role="status" aria-live="polite" className="mt-2 text-xs text-muted">
                  Loading…
                </p>
              ) : null}
              {error ? (
                <p role="alert" className="mt-2 flex flex-wrap items-center gap-2 text-xs text-danger">
                  <span>{error}</span>
                  <button type="button" onClick={retry} className="text-accent hover:underline">
                    Try again
                  </button>
                </p>
              ) : null}
            </header>

            {failure ? (
              <p role="alert" className="px-4 py-2 text-sm wrap-anywhere text-danger">
                {failure}
              </p>
            ) : null}

            <ArchivedBulkActionBar busy={pendingIds.size > 0} onRestore={restore} />

            <DataTable
              embedded
              select
              rowHref={(row) => `/contacts/${row.id}`}
              actions={(row) => (
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<RotateCcw className="size-4" aria-hidden />}
                  disabled={pendingIds.has(row.id)}
                  isLoading={pendingIds.has(row.id)}
                  onClick={() => void restore([row.id])}
                >
                  Restore
                </Button>
              )}
              columns={columns}
              rows={data.rows}
              getRowKey={(row) => row.id}
              sort={view.sort}
              sortBasePath="/contacts/archived"
              sortParams={tableParams}
              empty={
                <div className="px-4 py-8 text-center">
                  <p className="text-sm text-muted">
                    {searching ? "No archived contacts match that search." : "No archived contacts."}
                  </p>
                  {searching ? (
                    <button
                      type="button"
                      onClick={clearSearch}
                      className="touch-target mt-2 inline-flex items-center text-sm text-accent hover:underline"
                    >
                      Clear search
                    </button>
                  ) : (
                    <Link
                      href="/contacts"
                      className="touch-target mt-2 inline-flex items-center text-sm text-accent hover:underline"
                    >
                      Back to contacts
                    </Link>
                  )}
                </div>
              }
            />

            {data.total > 0 ? (
              <footer className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs tabular-nums text-muted">
                <p>
                  {`Showing ${(view.page - 1) * CONTACTS_PAGE_SIZE + 1} to ${Math.min(view.page * CONTACTS_PAGE_SIZE, data.total)} of ${data.total}`}
                </p>
                <Pagination
                  page={view.page}
                  pages={pageCount}
                  href={(target) => archivedHref({ ...view, page: target })}
                  label="Archived contact pages"
                />
              </footer>
            ) : null}
          </CardBody>
        </Card>
      </div>
    </SelectionProvider>
  );
}

function ArchivedBulkActionBar({
  busy,
  onRestore,
}: {
  busy: boolean;
  onRestore: (ids: string[]) => Promise<void>;
}) {
  const { selected, clear } = useSelection();
  const [running, setRunning] = useState(false);
  const count = selected.size;
  if (count === 0) return null;

  async function run() {
    const ids = [...selected];
    if (ids.length === 0 || busy || running) return;
    setRunning(true);
    try {
      await onRestore(ids);
      clear();
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="px-4 py-3">
      <div className="flex flex-wrap items-center gap-2 rounded-card border border-hairline bg-surface px-4 py-3">
        <p className="text-sm font-medium text-ink">
          {count} {bulkCountWord("contact", count)} selected
        </p>
        <Button
          size="sm"
          variant="secondary"
          disabled={busy || running}
          isLoading={running}
          icon={<RotateCcw className="size-4" aria-hidden />}
          onClick={() => void run()}
        >
          Restore
        </Button>
        <button
          type="button"
          className="touch-target ml-auto text-xs text-accent hover:underline disabled:opacity-60"
          disabled={busy || running}
          onClick={clear}
        >
          Clear selection
        </button>
      </div>
    </div>
  );
}
