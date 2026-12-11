"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Archive,
  Bell,
  BellOff,
  CheckCheck,
  CircleCheck,
  Clock,
  Ellipsis,
  ExternalLink,
  Inbox,
  Mail,
  MailOpen,
  Search,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Checkbox, Input, Select } from "@/components/ui/Input";
import { cn } from "@/lib/utils/cn";
import type { NotificationItem, NotificationKind, NotificationStatus } from "@/lib/notifications";
import { setNotificationStateAction } from "@/lib/notifications/actions";
import { CountBadge } from "./CountBadge";
import { EmptyState } from "./EmptyState";
import { Popover } from "./Popover";
import { useToast } from "./useToast";

const KIND_LABEL: Record<NotificationKind, string> = {
  decision: "Decision",
  email: "Email",
  notice: "Notification",
};

const KIND_ICON: Record<NotificationKind, LucideIcon> = {
  decision: CircleCheck,
  email: Mail,
  notice: Bell,
};

const TABS: { id: "all" | NotificationKind | NotificationStatus; label: string; icon: LucideIcon }[] = [
  { id: "all", label: "All", icon: Inbox },
  { id: "decision", label: "Decisions", icon: CircleCheck },
  { id: "email", label: "Email", icon: Mail },
  { id: "notice", label: "Notifications", icon: Bell },
  { id: "snoozed", label: "Snoozed", icon: Clock },
  { id: "done", label: "Done", icon: CheckCheck },
  { id: "archived", label: "Archived", icon: Archive },
];

const KIND_TABS = new Set<string>(["decision", "email", "notice"]);
const KIND_ROW = TABS.filter((item) => item.id === "all" || KIND_TABS.has(item.id));
const STATE_ROW = TABS.filter((item) => item.id !== "all" && !KIND_TABS.has(item.id));

/**
 * The two-pane inbox behind the bell. The left pane filters and lists the real
 * notifications. A row opens its detail in the right pane, and the detail holds
 * the same actions as the row menu.
 *
 * Read and status changes save to `notification_reads` per signed-in user, so
 * they survive a reload. The screen moves first and rolls back on a failure.
 */
export function NotificationsInbox({
  items,
  scope,
  emptyDescription,
  initialItemId,
}: {
  items: readonly NotificationItem[];
  scope: "client" | "admin";
  emptyDescription: string;
  /** Set by the bell panel links (`?n=`), so a click there lands on that detail. */
  initialItemId?: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [, startTransition] = useTransition();
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("all");
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("all");
  const [source, setSource] = useState("all");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [unreadOverrides, setUnreadOverrides] = useState<Record<string, boolean>>({});
  const [statuses, setStatuses] = useState<Record<string, NotificationStatus>>({});
  const [selectedId, setSelectedId] = useState<string | null>(initialItemId ?? null);

  const kindOptions = useMemo(
    () => [
      { value: "all", label: "All kinds" },
      ...Array.from(new Set(items.map((item) => item.kind))).map((value) => ({
        value,
        label: KIND_LABEL[value],
      })),
    ],
    [items],
  );

  const sourceOptions = useMemo(
    () => [
      { value: "all", label: "All sources" },
      ...Array.from(new Set(items.map((item) => item.source))).map((value) => ({
        value,
        label: value,
      })),
    ],
    [items],
  );

  const isUnread = (item: NotificationItem) => unreadOverrides[item.id] ?? item.unread;
  const statusOf = (item: NotificationItem) => statuses[item.id] ?? item.status ?? "open";
  const selected = items.find((item) => item.id === selectedId) ?? null;

  /** The screen moves at once, then the saved row confirms it or puts it back. */
  const persist = (
    item: NotificationItem,
    next: { read: boolean; status: NotificationStatus },
    successTitle: string,
  ) => {
    const previousRead = isUnread(item);
    const previousStatus = statusOf(item);
    setUnreadOverrides((current) => ({ ...current, [item.id]: !next.read }));
    setStatuses((current) => ({ ...current, [item.id]: next.status }));

    startTransition(async () => {
      const result = await setNotificationStateAction({ scope, itemId: item.id, ...next });
      if (!result.ok) {
        setUnreadOverrides((current) => ({ ...current, [item.id]: previousRead }));
        setStatuses((current) => ({ ...current, [item.id]: previousStatus }));
        toast.error("Not saved", result.error ?? "The notification state was not saved. Try again.");
        return;
      }
      toast.success(successTitle);
      // The header count is server data, so refetch it after the save lands.
      router.refresh();
    });
  };

  /** Opening a notification is reading it, so its unread mark clears and saves. */
  const open = (item: NotificationItem) => {
    setSelectedId(item.id);
    if (isUnread(item)) {
      persist(item, { read: true, status: statusOf(item) }, "Notification marked as read.");
    }
  };

  // The link id is the only trigger. A refresh of the feed must not re-open the
  // linked row or override the row the reader picks after arrival.
  useEffect(() => {
    const item = items.find((candidate) => candidate.id === initialItemId);
    if (item) open(item);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialItemId]);

  const markRead = (item: NotificationItem) => {
    const nextRead = isUnread(item);
    persist(
      item,
      { read: nextRead, status: statusOf(item) },
      nextRead ? "Notification marked as read." : "Notification marked as unread.",
    );
  };

  const moveTo = (item: NotificationItem, status: NotificationStatus) => {
    const saved = { read: !isUnread(item), status };
    setSelectedId(null);
    persist(
      item,
      saved,
      status === "snoozed" ? "Notification snoozed." : "Notification moved to the archive.",
    );
  };

  // Only open, unread rows count, so the tab numbers match what is waiting.
  const unreadCounts: Record<string, number> = { all: 0, decision: 0, email: 0, notice: 0 };
  for (const item of items) {
    if (!isUnread(item) || statusOf(item) !== "open") continue;
    unreadCounts.all = (unreadCounts.all ?? 0) + 1;
    unreadCounts[item.kind] = (unreadCounts[item.kind] ?? 0) + 1;
  }

  const visible = items.filter((item) => {
    const status = statusOf(item);
    const inTab = tab === "all" || (KIND_TABS.has(tab) ? item.kind === tab : status === tab);
    const inKind = kind === "all" || item.kind === kind;
    const inSource = source === "all" || item.source === source;
    const inUnread = !unreadOnly || isUnread(item);
    const text = `${item.label} ${item.detail} ${item.source}`.toLowerCase();
    return inTab && inKind && inSource && inUnread && text.includes(query.trim().toLowerCase());
  });

  // The same event can arrive several times in one minute. One row with a count
  // reads as one problem; a row per copy reads as a broken list.
  const groups = useMemo(() => {
    const map = new Map<string, NotificationItem[]>();
    for (const item of visible) {
      const key = `${item.kind}|${item.label}|${item.detail}|${item.source}|${item.time ?? ""}`;
      const list = map.get(key);
      if (list) list.push(item);
      else map.set(key, [item]);
    }
    return [...map.values()];
  }, [visible]);

  const selectedGroup = selected
    ? (groups.find((group) => group.some((entry) => entry.id === selected.id)) ?? [selected])
    : null;

  return (
    <div className="overflow-hidden rounded-card border border-hairline bg-bg">
      {/* Seven filters wrap to as many rows as the width needs, so no label is
          offscreen on a phone and the bar stays one row on a wide screen. */}
      <div className="flex flex-wrap items-stretch gap-1 border-b border-hairline px-2">
        {/* The seven filters are two questions: what kind, and what state. Each
            group carries a name, so a screen reader says which it switches. */}
        {[
          { label: "Filter by kind", ids: KIND_ROW },
          { label: "Filter by state", ids: STATE_ROW },
        ].map((group) => (
          <div
            key={group.label}
            role="group"
            aria-label={group.label}
            className="flex flex-wrap items-stretch gap-1"
          >
            {group.ids.map(({ id, label, icon: Icon }) => {
              const count = unreadCounts[id] ?? 0;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={tab === id}
                  aria-label={count > 0 ? `${label}, ${count} unread` : undefined}
                  onClick={() => setTab(id)}
                  className={cn(
                    "relative inline-flex min-h-11 shrink-0 items-center gap-1.5 px-2.5 py-2.5 text-xs font-medium transition-colors md:min-h-0",
                    tab === id ? "text-accent" : "text-muted hover:text-ink",
                  )}
                >
                  <Icon className="size-3.5" aria-hidden />
                  {label}
                  {count > 0 ? <CountBadge count={count} /> : null}
                  {tab === id ? (
                    <span
                      aria-hidden
                      className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-accent"
                    />
                  ) : null}
                </button>
              );
            })}
          </div>
        ))}
      </div>

      <div className="grid lg:min-h-[calc(100vh-9rem)] lg:grid-cols-[21.25rem_minmax(0,1fr)]">
        <div className="min-w-0 border-b border-hairline lg:max-h-[calc(100vh-9rem)] lg:overflow-y-auto lg:border-r lg:border-b-0">
          <div className="space-y-2 border-b border-hairline p-3">
            <Input
              label="Search notifications"
              isLabelHidden
              size="sm"
              placeholder="Search"
              value={query}
              startIcon={<Search className="size-3.5" aria-hidden />}
              onChange={(event) => setQuery(event.target.value)}
            />
            {/* Two selects side by side need more width than a 320 px phone
                has, so they stack there and sit in one row from 24rem up. */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Select
                label="Kind"
                isLabelHidden
                size="sm"
                value={kind}
                options={kindOptions}
                onChange={setKind}
                className="min-w-0"
              />
              <Select
                label="Source"
                isLabelHidden
                size="sm"
                value={source}
                options={sourceOptions}
                onChange={setSource}
                className="min-w-0"
              />
            </div>
            <Checkbox label="Unread only" onChange={setUnreadOnly} />
          </div>

          {visible.length === 0 ? (
            <div className="px-4 py-6">
              <EmptyState icon={BellOff} title="Nothing here." description={emptyDescription} />
            </div>
          ) : (
            <ul>
              {groups.map((group) => {
                const item = group[0]!;
                const copies = group.length;
                const Icon = KIND_ICON[item.kind];
                const unread = isUnread(item);
                const active = item.id === selectedId;
                return (
                  <li
                    key={item.id}
                    className={cn(
                      "flex items-start border-b border-hairline transition-colors last:border-b-0 hover:bg-surface",
                      active ? "bg-surface" : undefined,
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => open(item)}
                      aria-pressed={active}
                      className="flex min-w-0 flex-1 gap-3 py-3 pr-2 pl-4 text-left"
                    >
                      <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full border border-hairline text-muted">
                        <Icon className="size-3.5" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex min-w-0 items-center gap-1.5">
                          {unread ? (
                            <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-accent" />
                          ) : null}
                          <span className="min-w-0 truncate text-sm font-semibold text-ink">
                            {item.label}
                          </span>
                          {copies > 1 ? <CountBadge count={copies} /> : null}
                        </span>
                        <span className="mt-0.5 line-clamp-2 block text-xs text-muted">
                          {item.detail}
                        </span>
                        <span className="mt-2 flex items-center gap-1.5">
                          <Badge className="shrink-0">{KIND_LABEL[item.kind]}</Badge>
                          <span className="min-w-0 truncate text-[0.6875rem] text-muted">{item.source}</span>
                          {item.time ? (
                            <span className="ml-auto shrink-0 text-[0.6875rem] whitespace-nowrap text-muted">
                              {item.time}
                            </span>
                          ) : null}
                        </span>
                      </span>
                    </button>

                    <div className="py-2.5 pr-2">
                      <Popover
                        label={`Actions for ${item.label}`}
                        align="end"
                        width="13rem"
                        panelClassName="p-1"
                        trigger={({ ref, isOpen, toggle }) => (
                          <button
                            ref={ref}
                            type="button"
                            aria-label={`Actions for ${item.label}`}
                            aria-expanded={isOpen}
                            aria-haspopup="dialog"
                            onClick={toggle}
                            className="inline-flex size-7 items-center justify-center rounded-control text-muted hover:bg-bg hover:text-ink aria-expanded:bg-bg aria-expanded:text-ink"
                          >
                            <Ellipsis className="size-4" aria-hidden />
                          </button>
                        )}
                      >
                        {(close) => (
                          <div className="flex flex-col">
                            <button
                              type="button"
                              onClick={() => {
                                open(item);
                                close();
                              }}
                              className="flex items-center gap-2 rounded-control px-2 py-1.5 text-left text-sm text-ink hover:bg-surface"
                            >
                              <ExternalLink className="size-4 shrink-0 text-muted" aria-hidden />
                              Open
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                markRead(item);
                                close();
                              }}
                              className="flex items-center gap-2 rounded-control px-2 py-1.5 text-left text-sm text-ink hover:bg-surface"
                            >
                              {unread ? (
                                <MailOpen className="size-4 shrink-0 text-muted" aria-hidden />
                              ) : (
                                <Mail className="size-4 shrink-0 text-muted" aria-hidden />
                              )}
                              {unread ? "Mark as read" : "Mark as unread"}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                moveTo(item, "snoozed");
                                close();
                              }}
                              className="flex items-center gap-2 rounded-control px-2 py-1.5 text-left text-sm text-ink hover:bg-surface"
                            >
                              <Clock className="size-4 shrink-0 text-muted" aria-hidden />
                              Snooze
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                moveTo(item, "archived");
                                close();
                              }}
                              className="flex items-center gap-2 rounded-control px-2 py-1.5 text-left text-sm text-ink hover:bg-surface"
                            >
                              <Archive className="size-4 shrink-0 text-muted" aria-hidden />
                              Move to archive
                            </button>
                          </div>
                        )}
                      </Popover>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div
          className={cn(
            "flex min-h-0 flex-col border-t border-hairline lg:border-t-0",
            selected ? undefined : "border-t-0",
          )}
        >
          {selected ? (
            <div className="flex flex-1 flex-col">
              <div className="flex items-start gap-3 border-b border-hairline p-4 sm:p-5">
                <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full border border-hairline text-muted">
                  {(() => {
                    const Icon = KIND_ICON[selected.kind];
                    return <Icon className="size-4" aria-hidden />;
                  })()}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge>{KIND_LABEL[selected.kind]}</Badge>
                    <span className="text-[0.6875rem] text-muted">{selected.source}</span>
                    {selected.time ? (
                      <span className="ml-auto text-[0.6875rem] text-muted">{selected.time}</span>
                    ) : null}
                  </div>
                  <h2 className="mt-2 flex min-w-0 items-center gap-1.5 text-base font-semibold text-ink">
                    {isUnread(selected) ? (
                      <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-accent" />
                    ) : null}
                    <span className="min-w-0">{selected.label}</span>
                  </h2>
                </div>
              </div>

              <div className="flex-1 space-y-4 p-4 sm:p-5">
                {selected.fields?.length ? (
                  <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                    {selected.fields.map((field) => (
                      <div key={field.label} className="min-w-0">
                        <dt className="text-[0.6875rem] font-medium text-muted">{field.label}</dt>
                        <dd className="mt-0.5 text-sm break-words text-ink">{field.value}</dd>
                      </div>
                    ))}
                  </dl>
                ) : null}
                {selected.body ? (
                  <p className="text-sm leading-6 whitespace-pre-line text-ink">{selected.body}</p>
                ) : null}
                {!selected.body && !selected.fields?.length ? (
                  <p className="text-sm leading-6 whitespace-pre-line text-ink">{selected.detail}</p>
                ) : null}
                {selectedGroup && selectedGroup.length > 1 ? (
                  <div className="min-w-0">
                    <p className="text-[0.6875rem] font-medium text-muted">
                      {`All ${selectedGroup.length} in this minute`}
                    </p>
                    <ul className="mt-1 space-y-0.5 text-xs text-muted">
                      {selectedGroup.map((entry) => (
                        <li key={entry.id} className="truncate">
                          {entry.time ?? "No time"}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>

              <div className="flex flex-wrap gap-2 border-t border-hairline p-4 sm:p-5">
                <Button
                  href={selected.href}
                  variant="primary"
                  size="sm"
                  icon={<ExternalLink className="size-4" aria-hidden />}
                >
                  Open
                </Button>
                <Button
                  size="sm"
                  onClick={() => markRead(selected)}
                  icon={
                    isUnread(selected) ? (
                      <MailOpen className="size-4" aria-hidden />
                    ) : (
                      <Mail className="size-4" aria-hidden />
                    )
                  }
                >
                  {isUnread(selected) ? "Mark as read" : "Mark as unread"}
                </Button>
                <Button
                  size="sm"
                  onClick={() => moveTo(selected, "snoozed")}
                  icon={<Clock className="size-4" aria-hidden />}
                >
                  Snooze
                </Button>
                <Button
                  size="sm"
                  onClick={() => moveTo(selected, "archived")}
                  icon={<Archive className="size-4" aria-hidden />}
                >
                  Move to archive
                </Button>
              </div>
            </div>
          ) : (
            <div className="hidden flex-1 flex-col items-center justify-center gap-2 px-6 py-10 text-center lg:flex">
              <span className="flex size-10 items-center justify-center rounded-full border border-hairline bg-surface text-muted">
                <BellOff className="size-4" aria-hidden />
              </span>
              <p className="text-sm font-medium text-ink">No notification open.</p>
              <p className="max-w-xs text-xs leading-5 text-muted">
                Choose a notification on the left to read it.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
