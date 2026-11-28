import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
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
 * below `md` so nothing needs horizontal scrolling.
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
  rowHref,
  rowLabel,
}: {
  columns: Column<T>[];
  rows: T[];
  getRowKey: (row: T) => string;
  empty?: ReactNode;
  sort?: SortState;
  sortBasePath?: string;
  sortParams?: TableParams;
  select?: boolean;
  rowHref?: (row: T) => string;
  rowLabel?: (row: T) => string;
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

  return (
    <div className="overflow-hidden rounded-card border border-hairline" style={OWN_FRAME}>
      <Table density="compact" dividers="rows" hasHover className="text-left">
        <TableHeader className="hidden md:table-header-group">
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
          </TableRow>
        </TableHeader>
        <TableBody>
          {sorted.map((row) => {
            const href = rowHref?.(row);
            return (
              <TableRow
                key={getRowKey(row)}
                data-row-href={href}
                tabIndex={href ? 0 : undefined}
                className={cn("block md:table-row", href && "cursor-pointer")}
              >
                {select ? (
                  <TableCell className="flex items-start justify-between gap-4 md:table-cell md:w-10">
                    <span className="shrink-0 text-xs text-muted md:hidden">Select</span>
                    <SelectRowCheckbox id={getRowKey(row)} label={rowLabel?.(row) ?? getRowKey(row)} />
                  </TableCell>
                ) : null}
                {columns.map((column) => (
                  <TableCell
                    key={column.key}
                    className={cn(
                      "flex items-start justify-between gap-4 md:table-cell",
                      column.className,
                    )}
                  >
                    <span className="shrink-0 text-xs text-muted md:hidden">{column.header}</span>
                    <span className="min-w-0 text-right md:text-left">{column.render(row)}</span>
                  </TableCell>
                ))}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
