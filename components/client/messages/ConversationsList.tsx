import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import type { ConversationFilter, ConversationSummary } from "@/lib/db/conversations";
import { formatRelative } from "@/lib/utils/format";

const TABS: Array<{ id: ConversationFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "unread", label: "Unread" },
  { id: "reply", label: "Needs a reply" },
];

function href(filter: ConversationFilter, search: string, key?: string) {
  const params = new URLSearchParams();
  if (filter !== "all") params.set("view", filter);
  if (search) params.set("q", search);
  if (key) params.set("c", key);
  return "/messages" + (params.size ? `?${params}` : "");
}

export function ConversationsList({
  rows,
  filter,
  search,
  activeKey,
  emptySearch,
}: {
  rows: ConversationSummary[];
  filter: ConversationFilter;
  search: string;
  activeKey: string | null;
  emptySearch: string;
}) {
  return (
    <Card>
      <CardHeader title="Conversations" />
      <CardBody className="space-y-3 border-t border-hairline">
        <form action="/messages" method="get" className="flex gap-2">
          {filter !== "all" ? <input type="hidden" name="view" value={filter} /> : null}
          <label htmlFor="conversation-search" className="sr-only">
            Search messages
          </label>
          <input
            id="conversation-search"
            name="q"
            defaultValue={search}
            placeholder="Search a name or a message…"
            className="min-h-11 min-w-0 flex-1 rounded-control border border-hairline bg-surface px-3 text-sm text-ink placeholder:text-muted"
          />
          <Button size="sm" type="submit" variant="secondary">
            Search
          </Button>
        </form>

        <nav aria-label="Inbox views" className="flex flex-wrap gap-1">
          {TABS.map((tab) => (
            <Link
              key={tab.id}
              href={href(tab.id, search)}
              aria-current={filter === tab.id ? "page" : undefined}
              className={`flex min-h-11 items-center rounded-control px-3 text-sm ${
                filter === tab.id ? "bg-raised font-semibold text-ink" : "text-muted hover:text-ink"
              }`}
            >
              {tab.label}
            </Link>
          ))}
        </nav>

        {rows.length === 0 ? (
          <p className="py-2 text-sm text-muted">{emptySearch}</p>
        ) : (
          <ul className="-mx-2 divide-y divide-hairline">
            {rows.map((row) => (
              <li key={row.key}>
                <Link
                  href={href(filter, search, row.key)}
                  aria-current={activeKey === row.key ? "true" : undefined}
                  className={`flex min-h-11 items-start gap-3 rounded-control px-2 py-2.5 hover:bg-raised ${
                    activeKey === row.key ? "bg-raised" : ""
                  }`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2">
                      <span className="truncate text-sm font-medium text-ink">{row.name}</span>
                      {row.company ? (
                        <span className="truncate text-xs text-muted">{row.company}</span>
                      ) : null}
                    </span>
                    <span className="mt-0.5 block truncate text-sm text-muted">{row.preview}</span>
                  </span>
                  <span className="shrink-0 text-right text-xs text-muted">
                    <span className="block">{formatRelative(row.at)}</span>
                    <span className="mt-1 flex items-center justify-end gap-1">
                      {row.unread > 0 ? <Badge tone="ok">{row.unread} new</Badge> : null}
                      {row.needsReply ? <Badge tone="warn">Reply</Badge> : null}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}
