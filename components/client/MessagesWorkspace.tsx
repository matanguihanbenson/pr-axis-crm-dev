"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCheck,
  ChevronDown,
  CircleDot,
  Inbox,
  Layers,
  Mail,
  MessageCircle,
  Plus,
  Search,
  Send,
  Users,
} from "lucide-react";
import { updateInbox } from "@/app/(client)/messages/actions";
import type { InboxMessage, Platform } from "@/lib/db/inbox";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { LiveSearchField } from "@/components/shared/LiveSearchField";
import { EmptyState } from "@/components/shared/EmptyState";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { Modal } from "@/components/shared/Modal";
import { useToast } from "@/components/shared/useToast";
import { formatRelative } from "@/lib/utils/format";

const sources = [
  { id: "team", label: "Team messages", icon: Users },
  { id: "sms", label: "Text messages", icon: MessageCircle },
  { id: "email", label: "Email", icon: Mail },
] as const;

export function MessagesWorkspace({
  platform,
  unread,
  search,
  page,
  counts,
  rows,
  total,
}: {
  platform: Platform;
  unread: boolean;
  search: string;
  page: number;
  counts: number[];
  rows: InboxMessage[];
  total: number;
}) {
  const router = useRouter();
  const toast = useToast();
  const [draft, setDraft] = useState("");
  const [adding, setAdding] = useState(false);
  const [selected, setSelected] = useState<InboxMessage | null>(null);
  const [pending, start] = useTransition();
  const draftRef = useRef<HTMLFormElement>(null);
  const active = sources.find((source) => source.id === platform)!;
  const unreadTotal = counts.reduce((sum, count) => sum + count, 0);
  function href(
    source = platform,
    onlyUnread = unread,
    term = search,
    index = 0,
  ) {
    const params = new URLSearchParams();
    if (source !== "team") params.set("platform", source);
    if (onlyUnread) params.set("view", "unread");
    if (term) params.set("q", term);
    if (index) params.set("page", String(index));
    return "/messages" + (params.size ? "?" + params : "");
  }
  function mutate(change: Parameters<typeof updateInbox>[0], sent = false) {
    start(async () => {
      try {
        const error = await updateInbox(change);
        if (error) {
          toast.error("Not saved", error);
          return;
        }
        if (sent) setDraft("");
        toast.success(sent ? "Message sent" : "Message marked as read");
        router.refresh();
      } catch {
        toast.error("Not saved", "Refresh your inbox and try again.");
      }
    });
  }
  const navClass = (on: boolean) =>
    "flex items-center gap-2 rounded-control px-3 py-2 text-sm " +
    (on
      ? "bg-raised font-semibold text-ink"
      : "text-muted hover:bg-raised hover:text-ink");
  return (
    <Card>
      <section
        aria-label="Message center"
        className="grid overflow-hidden rounded-card md:grid-cols-[15rem_minmax(0,1fr)]"
      >
        <aside className="border-b border-hairline md:border-b-0 md:border-r">
          <nav aria-label="Inbox views" className="space-y-3 p-3">
            <LiveSearchField
              param="q"
              initial={search}
              label="Search messages"
              placeholder="Search messages…"
            />
            <section>
              <Link
                className={navClass(!unread)}
                href={href(platform, false)}
                aria-current={!unread ? "page" : undefined}
              >
                <Inbox className="size-4" />
                All
              </Link>
              <Link
                className={navClass(unread)}
                href={href(platform, true)}
                aria-current={unread ? "page" : undefined}
              >
                <CircleDot className="size-4" />
                Unread
              </Link>
            </section>
            <details className="group border-t border-hairline pt-3">
              <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm font-medium">
                <Layers className="size-4 text-muted" />
                Platforms{" "}
                <span className="ml-auto">
                  <Badge>{unreadTotal}</Badge>
                </span>
                <ChevronDown className="size-4 transition-transform group-open:rotate-180" />
              </summary>
              {sources.map(({ id, label, icon: Icon }, i) => (
                <Link
                  key={id}
                  className={navClass(platform === id)}
                  href={href(id, unread, "")}
                >
                  <Icon className="size-4" />
                  {label}
                  <span className="ml-auto">
                    <Badge>{counts[i]}</Badge>
                  </span>
                </Link>
              ))}
              <button
                type="button"
                className={navClass(false)}
                onClick={() => setAdding(true)}
              >
                <Plus className="size-4" />
                Add platform
              </button>
            </details>
          </nav>
        </aside>
        <section className="flex min-w-0 flex-col bg-body">
          <CardHeader
            title={
              <span className="flex items-center gap-2">
                <active.icon className="size-4 text-accent" />
                {active.label}
              </span>
            }
            description={unread ? "Unread messages" : "All messages"}
            info={
              <InfoPopover
                title="Messages"
                body="Open a message to mark it as read for your account. Each platform has its own unread count."
              />
            }
          />
          <CardBody className="flex min-h-80 flex-1 flex-col gap-4 border-t border-hairline">
            {!rows.length ? (
              <section className="my-auto rounded-card border border-hairline bg-surface p-4">
                <EmptyState
                  icon={search ? Search : unread ? CheckCheck : active.icon}
                  title={
                    search
                      ? "No matching messages"
                      : unread
                        ? "You’re all caught up"
                        : platform === "team"
                          ? "Start a team conversation"
                          : "No messages yet"
                  }
                  description={
                    search
                      ? "Try a different name or keyword."
                      : unread
                        ? "New unread messages from this platform will appear here."
                        : platform === "team"
                          ? "Share an update with the people in your workspace."
                          : "Messages from this platform will appear here."
                  }
                  action={
                    platform === "team" && !unread && !search ? (
                      <Button
                        size="sm"
                        onClick={() =>
                          draftRef.current?.querySelector("input")?.focus()
                        }
                      >
                        Write a message
                      </Button>
                    ) : undefined
                  }
                />
              </section>
            ) : (
              <ul className="divide-y divide-hairline">
                {rows.map((row) => (
                  <li key={row.id}>
                    <button
                      type="button"
                      className="flex w-full items-start gap-3 rounded-control p-3 text-left hover:bg-raised"
                      onClick={() => {
                        setSelected(row);
                        if (row.unread)
                          mutate({ action: "read", id: row.id, platform });
                      }}
                    >
                      <span className="grid size-9 shrink-0 place-items-center rounded-control bg-raised font-semibold">
                        {row.label.slice(0, 1)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <strong className="block truncate text-sm">
                          {row.label}
                        </strong>
                        <span className="block truncate text-sm text-muted">
                          {row.body}
                        </span>
                      </span>
                      <span className="text-xs text-muted">
                        {formatRelative(row.created_at)}
                        {row.unread && (
                          <span className="block text-accent">Unread</span>
                        )}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {(page > 0 || (page + 1) * 50 < total) && (
              <nav className="flex justify-between">
                {page > 0 && (
                  <Link href={href(platform, unread, search, page - 1)}>
                    Previous
                  </Link>
                )}
                {(page + 1) * 50 < total && (
                  <Link href={href(platform, unread, search, page + 1)}>
                    Next
                  </Link>
                )}
              </nav>
            )}
          </CardBody>
          {platform === "team" && (
            <form
              ref={draftRef}
              className="flex items-end gap-2 border-t border-hairline p-4"
              onSubmit={(event) => {
                event.preventDefault();
                if (!pending && draft.trim())
                  mutate({ action: "send", body: draft }, true);
              }}
            >
              <Input
                className="flex-1"
                label="Team message"
                isLabelHidden
                placeholder="Message your team…"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                maxLength={4000}
                required
              />
              <Button
                icon={<Send className="size-4" />}
                variant="primary"
                type="submit"
                disabled={pending || !draft.trim()}
              >
                Send
              </Button>
            </form>
          )}
        </section>
        <Modal
          open={adding}
          onClose={() => setAdding(false)}
          title="Add platform"
          description="Manage available accounts in Connections."
        >
          <p className="mb-4 text-sm text-muted">
            Messenger, Instagram, Telegram, WhatsApp, and website inquiry
            inboxes are planned.
          </p>
          <Button href="/settings?tab=connections">Open connections</Button>
        </Modal>
        <Modal
          open={!!selected}
          onClose={() => setSelected(null)}
          title={selected?.label ?? "Message"}
          description={
            selected ? formatRelative(selected.created_at) : undefined
          }
        >
          <p className="whitespace-pre-wrap break-words">{selected?.body}</p>
          {selected?.status && (
            <p className="mt-3 text-xs text-muted">{selected.status}</p>
          )}
          {selected?.contact_id && (
            <Link
              href={`/contacts/${selected.contact_id}`}
              className="text-sm text-accent"
            >
              Open contact history
            </Link>
          )}
        </Modal>
      </section>
    </Card>
  );
}
