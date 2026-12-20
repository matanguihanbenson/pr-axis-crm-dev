"use client";

import { ArrowRight, Bell, BellOff, Search, Settings } from "lucide-react";
import Link from "next/link";
import { createContext, useContext, type ReactNode } from "react";
import { useGlobalSearch } from "@/components/client/GlobalSearch";
import { Button } from "@/components/ui/Button";
import type { AppNotification } from "@/lib/notifications";
import { CountBadge } from "./CountBadge";
import { EmptyState } from "./EmptyState";
import { Popover } from "./Popover";

type HeaderUtilitiesValue = {
  notifications: AppNotification[];
  /** The face's full notification list, shown as the panel's footer link. */
  notificationsHref?: string;
  settingsHref?: string;
};

const HeaderUtilitiesContext = createContext<HeaderUtilitiesValue>({ notifications: [] });

export function HeaderUtilitiesProvider({
  value,
  children,
}: {
  value: HeaderUtilitiesValue;
  children: ReactNode;
}) {
  return <HeaderUtilitiesContext value={value}>{children}</HeaderUtilitiesContext>;
}

/**
 * The bell and the settings button at the far right of the page bar. The bell
 * lists the unread feed rows, and a row opens that notification in the inbox.
 */
export function HeaderUtilities() {
  const { notifications, notificationsHref, settingsHref } = useContext(HeaderUtilitiesContext);
  const search = useGlobalSearch();
  const total = notifications.length;
  // The bell stays once the inbox exists, even with nothing unread, so the
  // header does not lose a control when the last row is read.
  const hasBell = Boolean(notificationsHref) || total > 0;

  if (!search && !settingsHref && !hasBell) return null;

  return (
    <div className="flex items-center gap-1">
      {search ? (
        <button
          type="button"
          aria-label="Search this business"
          aria-keyshortcuts="Control+K Meta+K"
          title="Search this business (Ctrl+K)"
          onClick={search.open}
          className="inline-flex size-7 touch-target items-center justify-center rounded-control text-muted hover:bg-surface hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <Search className="size-4" aria-hidden />
        </button>
      ) : null}
      {hasBell ? (
        <Popover
          label="Notifications"
          align="end"
          width="20rem"
          panelClassName="overflow-hidden p-0"
          trigger={({ ref, isOpen, toggle }) => (
            <button
              ref={ref}
              type="button"
              aria-label={total > 0 ? `Notifications, ${total} unread` : "Notifications"}
              aria-expanded={isOpen}
              aria-haspopup="dialog"
              onClick={toggle}
              className="relative inline-flex size-7 touch-target items-center justify-center rounded-control text-muted hover:bg-surface hover:text-ink aria-expanded:bg-surface aria-expanded:text-ink"
            >
              <Bell className="size-4" aria-hidden />
              {total > 0 ? (
                <CountBadge count={total} className="absolute -top-1 -right-1.5" />
              ) : null}
            </button>
          )}
        >
          {(close) => (
            <>
              <p className="px-4 py-2.5 text-sm font-semibold text-ink">Notifications</p>

              <div className="border-t border-hairline">
                {notifications.length === 0 ? (
                  <EmptyState compact icon={BellOff} title="No unread items." />
                ) : (
                  <ul className="max-h-80 overflow-y-auto py-1">
                    {notifications.map((item) => (
                      <li key={item.id}>
                        <Link
                          href={notificationsHref ? `${notificationsHref}?n=${encodeURIComponent(item.id)}` : item.href}
                          onClick={close}
                          className="flex flex-col gap-0.5 px-4 py-2 hover:bg-surface"
                        >
                          <span className="flex items-baseline justify-between gap-3">
                            <span className="min-w-0 truncate text-sm text-ink">{item.label}</span>
                            {item.time ? (
                              <span className="shrink-0 text-[0.6875rem] whitespace-nowrap text-muted">
                                {item.time}
                              </span>
                            ) : null}
                          </span>
                          {item.detail ? (
                            <span className="line-clamp-1 text-xs text-muted">{item.detail}</span>
                          ) : null}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {notificationsHref ? (
                <div className="border-t border-hairline">
                  <Link
                    href={notificationsHref}
                    onClick={close}
                    className="flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-medium text-accent hover:bg-surface"
                  >
                    See all notifications
                    <ArrowRight className="size-3.5" aria-hidden />
                  </Link>
                </div>
              ) : null}
            </>
          )}
        </Popover>
      ) : null}
      {settingsHref ? (
        <Button
          href={settingsHref}
          variant="ghost"
          size="sm"
          iconOnly
          aria-label="Settings"
          icon={<Settings className="size-4" aria-hidden />}
        />
      ) : null}
    </div>
  );
}
