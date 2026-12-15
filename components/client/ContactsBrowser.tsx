"use client";

import { Avatar } from "@astryxdesign/core/Avatar";
import Link from "next/link";
import { ArchiveRestore, Users } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { loadContactsPageAction } from "@/app/(client)/contacts/actions";
import { ContactFilters } from "@/components/client/ContactFilters";
import { ContactRowActions } from "@/components/client/contacts/ContactRowActions";
import { useCachedViews } from "@/components/client/useCachedViews";
import { ContactMethods } from "@/components/shared/ContactMethods";
import { DataTable, parseSort, type Column, type SortState, type TableParams } from "@/components/shared/DataTable";
import { EmptyState } from "@/components/shared/EmptyState";
import { PanelError } from "@/components/shared/PageError";
import { Pagination } from "@/components/shared/Pagination";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { CONTACTS_PAGE_SIZE, type ContactsListData, type ContactsListQuery } from "@/lib/contacts-list";
import type { Contact } from "@/lib/db/types";
import type { PageFailure } from "@/lib/errors/copy";
import { formatDate, formatRelative, sourceLabel } from "@/lib/utils/format";

type ContactSort = NonNullable<SortState>;

const DEFAULT_SORT: ContactSort = { key: "activity", direction: "desc" };

type ContactsView = {
  q: string;
  company: string;
  tag: string;
  showDeleted: boolean;
  page: number;
  sort: ContactSort;
};

function contactsKey(view: Pick<ContactsView, "q" | "company" | "tag" | "showDeleted" | "page">) {
  return JSON.stringify({
    q: view.q,
    company: view.company,
    tag: view.tag,
    showDeleted: view.showDeleted,
    page: view.page,
  });
}

function contactsHref(view: ContactsView) {
  const params = new URLSearchParams();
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
  timeZone,
  initial,
}: {
  companies: { id: string; name: string }[];
  tags: string[];
  filtersFailure: PageFailure | null;
  contactsFailure: PageFailure | null;
  totalFailure: PageFailure | null;
  timeZone: string;
  initial: {
    rows: Contact[];
    total: number;
    q: string;
    company: string;
    tag: string;
    showDeleted: boolean;
    page: number;
    sort: SortState;
  };
}) {
  const initialView: ContactsView = {
    q: initial.q,
    company: initial.company,
    tag: initial.tag,
    showDeleted: initial.showDeleted,
    page: initial.page,
    sort: initial.sort ?? DEFAULT_SORT,
  };
  const [view, setView] = useState<ContactsView>(initialView);
  const viewRef = useRef(view);
  const [searchText, setSearchText] = useState(initial.q);
  const initialData = useMemo<ContactsListData>(
    () => ({ rows: initial.rows, total: initial.total }),
    [initial.rows, initial.total],
  );
  const { data, loading, error, select, prefetch, retry } = useCachedViews<ContactsListData>({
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
    if (view.q || view.company || view.tag || view.showDeleted) {
      prefetch(contactsKey({ q: "", company: "", tag: "", showDeleted: false, page: 1 }));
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

  const columns: Column<Contact>[] = [
    {
      key: "name",
      header: "Name",
      sortValue: (row) => row.name.toLowerCase(),
      render: (row) => (
        <Link
          href={`/contacts/${row.id}`}
          className="inline-flex max-w-full items-center gap-2.5 text-left font-semibold wrap-anywhere text-ink hover:text-accent"
        >
          <Avatar name={row.name} alt="" tooltip={false} size="sm" />
          <span className="min-w-0">
            {row.name}
            <small className="block text-xs font-normal text-muted">{sourceLabel(row.source)}</small>
          </span>
          {row.deleted_at ? (
            <span className="ml-2 align-middle">
              <Badge tone="warn">Deleted</Badge>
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
          <Link className="text-accent hover:underline" href={`/companies/${row.company_id}`}>
            {companyNames.get(row.company_id)}
          </Link>
        ) : (
          <span className="text-muted">No company</span>
        ),
    },
    {
      key: "contact",
      header: "Phone and email",
      render: (row) => <ContactMethods phone={row.phone} email={row.email} />,
    },
    {
      key: "activity",
      header: "Last activity",
      sortValue: (row) => row.last_activity_at ?? "",
      render: (row) => <span className="text-muted">{formatRelative(row.last_activity_at)}</span>,
    },
    {
      key: "since",
      header: "Contact since",
      sortValue: (row) => row.won_at ?? "",
      render: (row) => <span className="text-muted">{formatDate(row.won_at, timeZone)}</span>,
    },
  ];

  const filtering = Boolean(view.q || view.company || view.tag);
  const pageCount = Math.max(1, Math.ceil(data.total / CONTACTS_PAGE_SIZE));
  const tableParams: TableParams = {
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
      value={{ company: view.company, tag: view.tag, showDeleted: view.showDeleted }}
      search={searchText}
      onSearchChange={setSearchText}
      onChange={(next) =>
        applyView(
          {
            ...viewRef.current,
            company: next.company,
            tag: next.tag,
            showDeleted: next.showDeleted,
            page: 1,
          },
          "replace",
        )
      }
    />
  );

  return (
    <div onClickCapture={onSamePageClick}>
      <Card className="@container">
        <CardBody flush className="divide-y divide-hairline">
          <header className="px-4 py-3">
            {filtersPanel}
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

          {contactsFailure ? (
            <PanelError failure={contactsFailure} />
          ) : (
            <DataTable
              embedded
              rowHref={(row) => `/contacts/${row.id}`}
              actions={(row) => (
                <ContactRowActions
                  contact={row}
                  companyName={row.company_id ? companyNames.get(row.company_id) : undefined}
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
                    filtering
                      ? "No matching contacts"
                      : view.showDeleted
                        ? "No deleted contacts"
                        : "No contacts yet"
                  }
                  description={
                    filtering
                      ? "Try another search or clear the filters."
                      : view.showDeleted
                        ? "Deleted contacts stay here for 30 days and can be restored from their record."
                        : "Win a lead on the Pipeline page, and the person appears here."
                  }
                  action={
                    filtering ? (
                      <Button href="/contacts">Clear filters</Button>
                    ) : view.showDeleted ? undefined : (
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
            <p className="text-xs text-muted">
              Open a deleted contact to restore it. Deleted contacts keep their history.
            </p>
          ) : null}
        </CardBody>
      </Card>
    </div>
  );
}
