/** Recently deleted: the words, the 30 day window and the sort, shared by the page and its tests. */

export const RECENTLY_DELETED_DAYS = 30;
export const RECENTLY_DELETED_ROWS = 50;

export const RECENTLY_DELETED_TYPES = ["contact", "project", "invoice", "quote"] as const;

export type RecentlyDeletedType = (typeof RECENTLY_DELETED_TYPES)[number];

export const RECENTLY_DELETED_LABEL: Record<RecentlyDeletedType, string> = {
  contact: "Client",
  project: "Project",
  invoice: "Invoice",
  quote: "Quote",
};

const LINKED_LABEL: Record<RecentlyDeletedType, [string, string]> = {
  contact: ["client", "clients"],
  project: ["project", "projects"],
  invoice: ["invoice", "invoices"],
  quote: ["quote", "quotes"],
};

export const RECENTLY_DELETED_COPY = {
  title: "Recently deleted",
  description:
    "Clients, projects, invoices and quotes you deleted in the last 30 days, newest first. Press Restore to bring one back.",
  empty: "Nothing was deleted in the last 30 days.",
  kept: "Only the last 30 days are kept here.",
  restore: "Restore",
  restoring: "Restoring...",
  deletedBy: "Deleted by",
  unknownActor: "Unknown",
  restoredTitle: "Restored",
  failedTitle: "Not restored",
  failedBody: "The record could not be restored. Check the record and try again.",
  infoTitle: "Recently deleted",
  infoBody:
    "Deleting a client, project, invoice or quote hides it and keeps it here for 30 days. Restore puts it back with its business and its links, exactly as it was. Nothing on this page deletes a record for good, and nothing else is changed. After 30 days the record is no longer listed or restorable.",
} as const;

export type RecentlyDeletedRow = {
  type: RecentlyDeletedType;
  id: string;
  name: string;
  deletedAt: string;
  deletedBy: string | null;
  deletedByName: string | null;
};

export function sinceDeleted(now: Date): string {
  const from = new Date(now.getTime() - RECENTLY_DELETED_DAYS * 24 * 60 * 60 * 1000);
  return from.toISOString();
}

export function recentlyDeletedWindow(now: Date): { from: string; to: string } {
  return { from: sinceDeleted(now), to: now.toISOString() };
}

/** Newest first, and a record older than the window is dropped. */
export function recentlyDeletedList(
  rows: ReadonlyArray<RecentlyDeletedRow>,
  window: { from: string; to: string },
): RecentlyDeletedRow[] {
  const from = Date.parse(window.from);
  const to = Date.parse(window.to);
  return rows
    .filter((row) => {
      const at = Date.parse(row.deletedAt);
      return Number.isFinite(at) && at >= from && at <= to;
    })
    .sort(
      (left, right) =>
        Date.parse(right.deletedAt) - Date.parse(left.deletedAt) ||
        left.name.localeCompare(right.name),
    );
}

export const RECENTLY_DELETED_DELETE = {
  confirm: "Delete",
  deleting: "Deleting...",
  failedTitle: "Not deleted",
  failed: "The record was not deleted.",
  noticeTitle: (kind: string) => `This ${kind} was deleted.`,
  noticeBody:
    "It is in Recently deleted, and it comes back from there for 30 days after it was deleted. Restore it there to open it again.",
  noticeLink: "Open Recently deleted",
} as const;

/** The confirm title and body, wrapping so a long name still reads plainly. */
export function deleteConfirmTitle(name: string): string {
  return `Delete ${name}?`;
}

export function deleteConfirmBody(
  type: RecentlyDeletedType,
  sent: boolean,
): string {
  const kept = "It goes to Recently deleted and comes back from there for 30 days.";
  if (!sent) return kept;
  const noun = type === "quote" ? "quote" : "invoice";
  const link = type === "quote" ? "The client has the quote link." : "The client has this invoice.";
  return `${kept} ${link} Deleting it here does not unsend the ${noun}.`;
}

export function deletedMessage(name: string): string {
  return `${name} deleted. It is in Recently deleted.`;
}

/** `Restored Ana Cruz and 2 invoices.` The record leads, the records that came with it follow. */
export function restoredMessage(
  name: string,
  linked: Partial<Record<RecentlyDeletedType, number>> = {},
): string {
  const parts = (Object.entries(linked) as Array<[RecentlyDeletedType, number]>)
    .filter(([, count]) => count > 0)
    .map(([kind, count]) => {
      const [one, many] = LINKED_LABEL[kind];
      return `${count} ${count === 1 ? one : many}`;
    });
  const tail = parts.length === 0 ? "" : ` and ${parts.join(", ")}`;
  return `${RECENTLY_DELETED_COPY.restoredTitle} ${name}${tail}.`;
}
