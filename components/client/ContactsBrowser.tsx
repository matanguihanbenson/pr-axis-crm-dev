"use client";

import { Avatar } from "@astryxdesign/core/Avatar";
import Link from "next/link";
import { ArchiveRestore, Users } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { loadContactsPageAction } from "@/app/(client)/contacts/actions";
import { setContactsArchivedAction, setContactsDeletedAction } from "@/app/(client)/bulk/actions";
import { AddPersonDialog } from "@/components/client/AddPersonDialog";
import { BulkActionBar, type BulkProgress } from "@/components/client/BulkActionBar";
import { ContactFilters } from "@/components/client/ContactFilters";
import { ContactRowActions } from "@/components/client/contacts/ContactRowActions";
import { ContactCsvButton } from "@/components/client/contacts/ContactCsvButton";
import { ContactsListSummary } from "@/components/client/contacts/ContactsListSummary";
import { useCachedViews } from "@/components/client/useCachedViews";
import { ContactMethods } from "@/components/shared/ContactMethods";
import { DataTable, parseSort, type Column, type SortState, type TableParams } from "@/components/shared/DataTable";
import { SelectionProvider } from "@/components/shared/DataTableSelection";
import { EmptyState } from "@/components/shared/EmptyState";
import { PanelError } from "@/components/shared/PageError";
import { Pagination } from "@/components/shared/Pagination";
import { PlanLimitLine } from "@/components/shared/PlanLimitLine";
import { useToast } from "@/components/shared/useToast";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { bulkBatches, bulkCountWord, type BulkAction, type BulkOutcome } from "@/lib/bulk";
import {
  CONTACTS_PAGE_SIZE,
  contactOwedCountWords,
  contactOwedOtherCurrencyWords,
  contactStripEmptyLine,
  contactStripLabel,
  contactStripOwedValues,
  isContactStripFilter,
  type ContactsListData,
  type ContactsListQuery,
  type ContactsStripSummary,
  type ContactStripFilter,
} from "@/lib/contacts-list";
import type { Contact } from "@/lib/db/types";
import type { PageFailure } from "@/lib/errors/copy";
import type { PlanLimitLineModel } from "@/lib/limits";
import { listCountLine } from "@/lib/list-count";
import { toastFailed } from "@/lib/toast";

type ContactSort = NonNullable<SortState>;

const DEFAULT_SORT: ContactSort = { key: "activity", direction: "desc" };

type ContactsView = {
  q: string;
  company: string;
  tag: string;
  showDeleted: boolean;
  filter: ContactStripFilter | null;
  page: number;
  sort: ContactSort;
};

type ContactActionKind = BulkAction | "restore-archived" | "restore-deleted";

function contactsKey(
  view: Pick<ContactsView, "q" | "company" | "tag" | "showDeleted" | "filter" | "page">,
) {
  return JSON.stringify({
    q: view.q,
    company: view.company,
    tag: view.tag,
    showDeleted: view.showDeleted,
    filter: view.filter,
    page: view.page,
  });
}

function contactsHref(view: ContactsView) {
  const params = new URLSearchParams();
  if (view.filter) params.set("filter", view.filter);
  if (view.q) params.set("q", view.q);
  if (view.company) params.set("company", view.company);
  if (view.tag) params.set("tag", view.tag);
  if (view.showDeleted) params.set("deleted", "on");
  if (view.sort.key !== DEFAULT_SORT.key || view.sort.direction !== DEFAULT_SORT.direction) {
    params.set("sort", view.sort.key);
    params.set("dir", view.sort.direction);
  }
  if (view.page > 1) params.set("page", String(view.page));
  const text = params.toString();
  return text ? `/contacts?${text}` : "/contacts";
}

function contactsViewFromSearch(search: string | URLSearchParams): ContactsView {
  const params = typeof search === "string" ? new URLSearchParams(search) : search;
  const page = Number.parseInt(params.get("page") ?? "1", 10);
  return {
    q: params.get("q") ?? "",
    company: params.get("company") ?? "",
    tag: params.get("tag") ?? "",
    showDeleted: params.get("deleted") === "on",
    filter:
      isContactStripFilter(params.get("filter")) ? (params.get("filter") as ContactStripFilter) : null,
    page: Number.isFinite(page) && page > 0 ? Math.min(page, 1_000_000) : 1,
    sort:
      parseSort(
        { sort: params.get("sort") ?? undefined, dir: params.get("dir") ?? undefined },
        DEFAULT_SORT,
      ) ?? DEFAULT_SORT,
  };
}

export function ContactsBrowser({
  companies,
  tags,
  filtersFailure,
  contactsFailure,
  totalFailure,
  limitLine = null,
  canExport,
  currency,
  summary,
  summaryFailure,
  owedCompanyCount = 0,
  initial,
}: {
  canExport: boolean;
  currency: string;
  companies: { id: string; name: string }[];
  tags: string[];
  filtersFailure: PageFailure | null;
  contactsFailure: PageFailure | null;
  totalFailure: PageFailure | null;
  summary: ContactsStripSummary | null;
  summaryFailure: PageFailure | null;
  owedCompanyCount?: number;
  limitLine?: PlanLimitLineModel | null;
  initial: {
    rows: Contact[];
    total: number;
    allTotal: number;
    q: string;
    company: string;
    tag: string;
    showDeleted: boolean;
    filter: ContactStripFilter | null;
    page: number;
    sort: SortState;
  };
}) {
  const toast = useToast();
  const initialView: ContactsView = {
    q: initial.q,
    company: initial.company,
    tag: initial.tag,
    showDeleted: initial.showDeleted,
    filter: initial.filter,
    page: initial.page,
    sort: initial.sort ?? DEFAULT_SORT,
  };
  const [view, setView] = useState<ContactsView>(initialView);
  const viewRef = useRef(view);
  const [searchText, setSearchText] = useState(initial.q);
  const initialData = useMemo<ContactsListData>(
    () => ({ rows: initial.rows, total: initial.total, allTotal: initial.allTotal }),
    [initial.rows, initial.total, initial.allTotal],
  );
  const { data, loading, error, select, prefetch, retry, update } = useCachedViews<ContactsListData>({
    initialKey: contactsKey(initialView),
    initialData,
    load: async (key) => {
      const query = JSON.parse(key) as ContactsListQuery;
      return loadContactsPageAction(query);
    },
    fallbackError: "Contacts could not load. Try again.",
  });

  const companyNames = useMemo(
    () => new Map(companies.map((company) => [company.id, company.name])),
    [companies],
  );

  function hideFromCachedViews(kind: ContactActionKind, ids: string[]) {
    const idSet = new Set(ids);
    return update((current, key) => {
      let parsed: Partial<ContactsListQuery> = {};
      try {
        parsed = JSON.parse(key) as Partial<ContactsListQuery>;
      } catch {
        // A key that is not a contacts view keeps its rows.
      }
      const showDeleted = parsed.showDeleted === true;
      const hide =
        kind === "archive"
          ? true
          : kind === "remove"
            ? !showDeleted
            : kind === "restore-archived"
              ? false
              : showDeleted;
      if (!hide) return current;
      const rows = current.rows.filter((row) => !idSet.has(row.id));
      const removed = current.rows.length - rows.length;
      if (removed === 0) return current;
      const activeRemoved = hide && (kind === "archive" || kind === "remove");
      return {
        ...current,
        rows,
        total: Math.max(0, current.total - removed),
        allTotal: activeRemoved ? Math.max(0, current.allTotal - removed) : current.allTotal,
      };
    });
  }

  async function runContactAction(
    kind: ContactActionKind,
    ids: string[],
    onProgress?: (progress: BulkProgress) => void,
  ): Promise<BulkOutcome> {
    let changed = 0;
    let refused = 0;
    let processed = 0;
    let error: string | null = null;

    for (const batch of bulkBatches(ids)) {
      if (onProgress && (kind === "archive" || kind === "remove")) {
        onProgress({ action: kind, done: processed, total: ids.length });
      }
      const rollback = hideFromCachedViews(kind, batch);
      let result: BulkOutcome;
      try {
        result =
          kind === "archive"
            ? await setContactsArchivedAction({ ids: batch, archived: true })
            : kind === "remove"
              ? await setContactsDeletedAction({ ids: batch, deleted: true })
              : kind === "restore-archived"
                ? await setContactsArchivedAction({ ids: batch, archived: false })
                : await setContactsDeletedAction({ ids: batch, deleted: false });
      } catch {
        rollback();
        error = "The contacts could not be changed. Try again.";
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
      const actionWords =
        kind === "archive"
          ? "archive the contacts"
          : kind === "remove"
            ? "remove the contacts"
            : "restore the contact";
      toast.show(toastFailed(actionWords, error));
    } else if (changed > 0 && refused === 0) {
      const countText = `${changed} ${bulkCountWord("contact", changed)}`;
      toast.success(
        kind === "archive" ? "Contacts archived" : kind === "remove" ? "Contacts removed" : "Contacts restored",
        kind === "archive"
          ? `${countText} archived.`
          : kind === "remove"
            ? `${countText} moved to the bin for 30 days.`
            : `${countText} back.`,
      );
    } else if (refused > 0) {
      toast.show({
        type: "warning",
        title: "Some contacts were not changed",
        message: `${refused} ${bulkCountWord("contact", refused)} could not be changed.`,
      });
    }
    return outcome;
  }

  const applyView = useCallback(
    (next: ContactsView, history: "push" | "replace" | "none") => {
      const previousKey = contactsKey(viewRef.current);
      const nextKey = contactsKey(next);
      viewRef.current = next;
      setView(next);
      if (nextKey !== previousKey) select(nextKey);
      if (history === "push") {
        window.history.pushState(window.history.state, "", contactsHref(next));
      } else if (history === "replace") {
        window.history.replaceState(window.history.state, "", contactsHref(next));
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
      const next = contactsViewFromSearch(window.location.search);
      setSearchText(next.q);
      applyView(next, "none");
    }
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [applyView]);

  useEffect(() => {
    const pageCount = Math.max(1, Math.ceil(data.total / CONTACTS_PAGE_SIZE));
    if (view.page < pageCount) prefetch(contactsKey({ ...view, page: view.page + 1 }));
    if (view.q || view.company || view.tag || view.showDeleted || view.filter) {
      prefetch(contactsKey({ q: "", company: "", tag: "", showDeleted: false, filter: null, page: 1 }));
    }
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
    if (url.pathname !== "/contacts") return;
    event.preventDefault();
    event.stopPropagation();
    const next = contactsViewFromSearch(url.searchParams);
    setSearchText(next.q);
    applyView(next, "push");
  }

  function clearFilters() {
    setSearchText("");
    applyView(
      {
        ...viewRef.current,
        q: "",
        company: "",
        tag: "",
        showDeleted: false,
        filter: null,
        page: 1,
      },
      "replace",
    );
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
          {row.deleted_at ? (
            <span className="ml-2 align-middle">
              <Badge tone="warn">Deleted</Badge>
            </span>
          ) : row.archived_at ? (
            <span className="ml-2 align-middle">
              <Badge tone="warn">Archived</Badge>
            </span>
          ) : null}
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
  ];

  const searching = Boolean(view.q.trim());
  const stripLabel = view.filter ? contactStripLabel(view.filter) : null;
  const owedRow = summary?.owed.find(
    (row) => row.currency.toUpperCase() === (currency ?? "USD").toUpperCase(),
  );
  const owedOtherCurrency = summary
    ? summary.owed
        .map((row) => row.currency.toUpperCase())
        .filter((code) => code !== (currency ?? "USD").toUpperCase())
    : [];
  const owedCountLine =
    view.filter === "owed" && summary
      ? contactOwedCountWords({
          contacts: summary.owedContactIds.length,
          companies: owedCompanyCount,
          moneyWords:
            contactStripOwedValues(
              [owedRow ?? { currency: currency ?? "USD", owedCents: 0 }],
              currency,
            )[0] ?? "",
        })
      : null;
  const stripEmpty = view.filter ? contactStripEmptyLine(view.filter) : null;
  const stripFilterActive = Boolean(view.filter && view.filter !== "contacts");
  const filtering = Boolean(view.q || view.company || view.tag || stripFilterActive);
  const hasFilters = Boolean(filtering || view.showDeleted);
  const firstRun = !hasFilters && data.allTotal === 0;
  const clearStripHref = contactsHref({ ...view, filter: null, page: 1 });
  const pageCount = Math.max(1, Math.ceil(data.total / CONTACTS_PAGE_SIZE));
  const tableParams: TableParams = {
    filter: view.filter ?? undefined,
    q: view.q || undefined,
    company: view.company || undefined,
    tag: view.tag || undefined,
    deleted: view.showDeleted ? "on" : undefined,
    page: view.page > 1 ? String(view.page) : undefined,
    ...(view.sort.key !== DEFAULT_SORT.key || view.sort.direction !== DEFAULT_SORT.direction
      ? { sort: view.sort.key, dir: view.sort.direction }
      : {}),
  };

  const filtersPanel = filtersFailure ? (
    <PanelError failure={filtersFailure} />
  ) : (
    <ContactFilters
      companies={companies}
      tags={tags}
      value={{
        company: view.company,
        tag: view.tag,
        showDeleted: view.showDeleted,
      }}
      search={searchText}
      onSearchChange={setSearchText}
      onClear={clearFilters}
      onChange={(next) =>
        applyView(
          {
            ...viewRef.current,
            company: next.company,
            tag: next.tag,
            showDeleted: next.showDeleted,
            page: 1,
            filter: next.showDeleted ? null : viewRef.current.filter,
          },
          "replace",
        )
      }
    />
  );

  return (
    <SelectionProvider ids={data.rows.map((row) => row.id)} itemName="contacts">
      <div onClickCapture={onSamePageClick}>
        <div className="mb-4 space-y-2">
          {summaryFailure ? (
            <PanelError failure={summaryFailure} />
          ) : summary ? (
            <ContactsListSummary
              summary={summary}
              currency={currency}
              activeFilter={view.filter}
            />
          ) : null}
          {owedCountLine ? (
            <p className="text-sm tabular-nums text-ink">{owedCountLine}</p>
          ) : null}
          {view.filter === "owed" && contactOwedOtherCurrencyWords(owedOtherCurrency) ? (
            <p className="text-xs text-muted">{contactOwedOtherCurrencyWords(owedOtherCurrency)}</p>
          ) : null}
          {view.filter && stripLabel ? (
            <p
              role="status"
              className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink"
            >
              <span>
                Showing: <span className="font-semibold">{stripLabel}</span>
              </span>
              <span className="text-muted">Press the filter again to clear it, or</span>
              <Link
                href={clearStripHref}
                className="inline-flex min-h-11 items-center px-1 text-accent underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                clear the filter
              </Link>
            </p>
          ) : null}
        </div>
        <Card className="@container">
        <CardBody flush className="divide-y divide-hairline">
          <header className="px-4 py-3">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p role="status" aria-live="polite" className="text-sm font-medium tabular-nums text-ink">
                {listCountLine({
                  shown: data.total,
                  total: data.allTotal,
                  one: "contact",
                  many: "contacts",
                })}
              </p>
              {canExport ? (
                <ContactCsvButton
                  params={{
                    q: view.q,
                    company: view.company,
                    tag: view.tag,
                    filter: view.filter ?? undefined,
                  }}
                />
              ) : null}
            </div>
            {filtersPanel}
            {limitLine ? (
              <div className="mt-2 min-w-0">
                <PlanLimitLine line={limitLine} />
              </div>
            ) : null}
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

          {!contactsFailure ? (
            <BulkActionBar
              noun="contact"
              onRun={(action, ids, onProgress) => runContactAction(action, ids, onProgress)}
            />
          ) : null}

          {contactsFailure ? (
            <PanelError failure={contactsFailure} />
          ) : (
            <DataTable
              embedded
              select
              rowHref={(row) => `/contacts/${row.id}`}
              actions={(row) => (
                <ContactRowActions
                  contact={row}
                  companyName={row.company_id ? companyNames.get(row.company_id) : undefined}
                  onArchive={async () => {
                    await runContactAction("archive", [row.id]);
                  }}
                  onRemove={async () => {
                    await runContactAction("remove", [row.id]);
                  }}
                  onRestore={async () => {
                    await runContactAction(
                      row.deleted_at ? "restore-deleted" : "restore-archived",
                      [row.id],
                    );
                  }}
                />
              )}
              columns={columns}
              rows={data.rows}
              getRowKey={(row) => row.id}
              sort={view.sort}
              sortBasePath="/contacts"
              sortParams={tableParams}
              empty={
                <EmptyState
                  headingLevel={2}
                  icon={view.showDeleted ? ArchiveRestore : Users}
                  title={
                    searching
                      ? "No contacts match that search."
                      : stripFilterActive
                        ? stripEmpty ?? "No contacts match these filters."
                        : filtering
                          ? "No contacts match these filters."
                          : view.showDeleted
                            ? "No deleted contacts."
                            : "No contacts yet."
                  }
                  description={
                    searching
                      ? "Try another name, company, email or phone, or clear the search."
                      : stripFilterActive
                        ? "Press the filter again to clear it, or clear the filters."
                        : filtering
                          ? "Try another filter or clear the filters."
                          : view.showDeleted
                            ? "Deleted contacts stay here for 30 days and can be restored from their record."
                            : firstRun
                              ? "A contact is a customer you work with, and their phone, email and company stay in one place here."
                              : "Win a lead on the Pipeline page, and the person appears here."
                  }
                  action={
                    hasFilters ? (
                      <Button onClick={clearFilters}>{searching ? "Clear search" : "Clear filters"}</Button>
                    ) : view.showDeleted ? undefined : firstRun ? (
                      <AddPersonDialog triggerLabel="Add contact" triggerClassName="min-h-11" />
                    ) : (
                      <Button href="/pipeline">Go to the Pipeline</Button>
                    )
                  }
                />
              }
            />
          )}

          {!contactsFailure && totalFailure ? (
            <footer className="px-4 py-3">
              <PanelError failure={totalFailure} />
            </footer>
          ) : !contactsFailure && data.total > 0 ? (
            <footer className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs tabular-nums text-muted">
              <p>
                {`Showing ${(view.page - 1) * CONTACTS_PAGE_SIZE + 1} to ${Math.min(view.page * CONTACTS_PAGE_SIZE, data.total)} of ${data.total}`}
              </p>
              <Pagination
                page={view.page}
                pages={pageCount}
                href={(target) => contactsHref({ ...view, page: target })}
              />
            </footer>
          ) : null}

          {!contactsFailure && view.showDeleted && data.rows.length > 0 ? (
            <p className="px-4 py-3 text-xs text-muted">
              Open a deleted contact to restore it. Deleted contacts keep their history.
            </p>
          ) : null}
        </CardBody>
      </Card>
      </div>
    </SelectionProvider>
  );
}
