import Link from "next/link";
import { Fragment, type CSSProperties, type ReactNode } from "react";
import { ChevronDown, ChevronUp, ChevronsUpDown } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
} from "@astryxdesign/core/Table";
import { cn } from "@/lib/utils/cn";
import { SelectAllCheckbox, SelectRowCheckbox } from "./DataTableSelection";

export type Column<T> = {
  key: string;
  header: ReactNode;
  render: (row: T) => ReactNode;
  sortValue?: (row: T) => string | number;
  /** A URL sortable header even when the page sorts on the server. */
  sortable?: boolean;
  numeric?: boolean;
  className?: string;
};

export type SortState = { key: string; direction: "asc" | "desc" } | null;

// Astryx Table bleeds to the nearest padding container's edges, and the app
// shell publishes those values, so inside this frame the grid would slide out
// past its own border and land the first column (the row checkboxes) on it.
// Zeroing the container padding here is the reset Astryx's Section uses.
const OWN_FRAME: CSSProperties = {
  "--container-padding-inline-start": "0px",
  "--container-padding-inline-end": "0px",
  "--container-padding-block-start": "0px",
  "--container-padding-block-end": "0px",
} as CSSProperties;

export type TableParams = Record<string, string | string[] | undefined>;

/** A row inside the table that names a group of the rows under it. */
export type DataTableGroup<T> = {
  by: (row: T) => string;
  /** The order the groups read in; the first occurrence when it is missing. */
  order?: string[];
  render: (key: string, rows: T[]) => ReactNode;
};

export function parseSort(
  params: { sort?: string; dir?: string },
  fallback: SortState,
): SortState {
  if (!params.sort) return fallback;
  return { key: params.sort, direction: params.dir === "desc" ? "desc" : "asc" };
}

function sortHref(
  basePath: string,
  params: TableParams,
  key: string,
  direction: "asc" | "desc" | null,
): string {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) {
    if (name === "sort" || name === "dir" || value === undefined) continue;
    if (Array.isArray(value)) {
      for (const entry of value) query.append(name, entry);
    } else {
      query.set(name, value);
    }
  }
  if (direction) {
    query.set("sort", key);
    query.set("dir", direction);
  }
  const text = query.toString();
  return text ? `${basePath}?${text}` : basePath;
}

/**
 * One table for the app. Sorting is a URL state so the table stays a server
 * component: a client table cannot receive the render functions the columns
 * need. Keeps the header on desktop and stacks each row into a labeled card
 * below `xl`, so a window too narrow for the columns loses none of them.
 *
 * `rowHref` makes the whole row open a page. The click and the Enter key are
 * handled by RowNavigator around the table, because a server component cannot
 * attach an event handler.
 */
export function DataTable<T>({
  columns,
  rows,
  getRowKey,
  empty,
  sort = null,
  sortBasePath,
  sortParams = {},
  select = false,
  embedded = false,
  rowHref,
  rowLabel,
  group,
  actions,
}: {
  columns: Column<T>[];
  rows: T[];
  getRowKey: (row: T) => string;
  empty?: ReactNode;
  sort?: SortState;
  sortBasePath?: string;
  sortParams?: TableParams;
  select?: boolean;
  /** The parent card already draws the outer border. */
  embedded?: boolean;
  rowHref?: (row: T) => string;
  rowLabel?: (row: T) => string;
  group?: DataTableGroup<T>;
  /** Icon actions rendered in a fixed, rightmost column. */
  actions?: (row: T) => ReactNode;
}) {
  if (rows.length === 0) return <>{empty}</>;

  const active = sort ? columns.find((column) => column.key === sort.key) : undefined;
  const sorted =
    active?.sortValue && sort
      ? rows.toSorted((a, b) => {
          const left = active.sortValue!(a);
          const right = active.sortValue!(b);
          if (left === right) return 0;
          const factor = sort.direction === "asc" ? 1 : -1;
          return left > right ? factor : -factor;
        })
      : rows;
  const span = columns.length + (select ? 1 : 0) + (actions ? 1 : 0);
  const buckets = group
    ? (group.order ?? [...new Set(sorted.map(group.by))])
        .map((key) => ({ key, rows: sorted.filter((row) => group.by(row) === key) }))
        .filter((bucket) => bucket.rows.length > 0)
    : null;

  const renderRow = (row: T) => {
    const href = rowHref?.(row);
    return (
      <TableRow
        key={getRowKey(row)}
        data-row-href={href}
        tabIndex={href ? 0 : undefined}
        className={cn("block w-full bg-surface max-xl:relative max-xl:border-b max-xl:border-hairline max-xl:last:border-b-0 xl:table-row", href && "cursor-pointer")}
      >
        {select ? (
          <TableCell className="hidden box-border xl:table-cell xl:w-10">
            <SelectRowCheckbox id={getRowKey(row)} label={rowLabel?.(row) ?? getRowKey(row)} />
          </TableCell>
        ) : null}
        {columns.map((column, index) => (
          <TableCell
            key={column.key}
            className={cn(
              "box-border flex min-w-0 items-start justify-between gap-3 max-xl:w-full max-xl:max-w-full max-xl:whitespace-normal sm:gap-4 xl:table-cell",
              column.className,
              column.numeric && "tabular-nums xl:text-right",
            )}
          >
            {/* A stacked row keeps the checkbox on the name line, not in a band
                of its own, so a reader knows which row it selects. */}
            <span className="flex max-w-1/3 items-center gap-2 wrap-anywhere max-xl:shrink-0">
              {select && index === 0 ? (
                <span className="xl:hidden">
                  <SelectRowCheckbox
                    id={getRowKey(row)}
                    label={rowLabel?.(row) ?? getRowKey(row)}
                  />
                </span>
              ) : null}
              <span className="text-xs text-muted xl:hidden">{column.header}</span>
            </span>
            <span className="min-w-0 max-w-full wrap-anywhere max-xl:whitespace-normal max-xl:text-right">{column.render(row)}</span>
          </TableCell>
        ))}
        {actions ? (
          <TableCell className="box-border flex w-full items-center justify-between gap-3 max-xl:border-t max-xl:border-hairline max-xl:bg-raised/30 xl:table-cell xl:w-40 xl:text-right">
            <span
              className="ml-auto flex shrink-0 items-center justify-end gap-1 max-xl:min-w-0 max-xl:max-w-full max-xl:flex-wrap"
              data-no-row-nav
            >
              {actions(row)}
            </span>
          </TableCell>
        ) : null}
      </TableRow>
    );
  };

  return (
    <div className={cn("min-w-0 overflow-hidden", !embedded && "rounded-card border border-hairline")} style={OWN_FRAME}>
      <Table density="compact" dividers="rows" hasHover className="block w-full max-w-full text-left xl:table">
        <TableHeader className="hidden bg-raised/60 xl:table-header-group">
          <TableRow isHeaderRow>
            {select ? (
              <TableHeaderCell scope="col" className="w-10">
                <SelectAllCheckbox />
              </TableHeaderCell>
            ) : null}
            {columns.map((column) => {
              const isActive = sort?.key === column.key;
              const canSort = (column.sortable || column.sortValue) && sortBasePath;
              return (
                <TableHeaderCell
                  key={column.key}
                  scope="col"
                  className={column.numeric ? "text-right" : undefined}
                  aria-sort={
                    isActive
                      ? sort.direction === "asc"
                        ? "ascending"
                        : "descending"
                      : undefined
                  }
                >
                  {canSort ? (
                    <Link
                      href={sortHref(
                        sortBasePath,
                        sortParams,
                        column.key,
                        !isActive ? "asc" : sort.direction === "asc" ? "desc" : null,
                      )}
                      className="inline-flex items-center gap-1 hover:text-ink"
                    >
                      {column.header}
                      <span aria-hidden="true" className={isActive ? "text-accent" : "text-muted/50"}>
                        {isActive && sort ? (
                          sort.direction === "asc" ? (
                            <ChevronUp className="h-4 w-4" />
                          ) : (
                            <ChevronDown className="h-4 w-4" />
                          )
                        ) : (
                          <ChevronsUpDown className="h-4 w-4" />
                        )}
                      </span>
                    </Link>
                  ) : (
                    column.header
                  )}
                </TableHeaderCell>
              );
            })}
            {actions ? (
              <TableHeaderCell scope="col" className="w-40 text-right">
                Actions
              </TableHeaderCell>
            ) : null}
          </TableRow>
        </TableHeader>
        <TableBody className="block w-full xl:table-row-group">
          {buckets
            ? buckets.map((bucket) => (
                <Fragment key={bucket.key}>
                  <TableRow className="block bg-surface xl:table-row">
                    <TableCell colSpan={span} className="block xl:table-cell">
                      {group?.render(bucket.key, bucket.rows)}
                    </TableCell>
                  </TableRow>
                  {bucket.rows.map(renderRow)}
                </Fragment>
              ))
            : sorted.map(renderRow)}
        </TableBody>
      </Table>
    </div>
  );
}
