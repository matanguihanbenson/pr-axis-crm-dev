"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { RotateCcw } from "lucide-react";
import { restoreRecentlyDeletedAction } from "@/app/(client)/settings/recently-deleted/actions";
import { useToast } from "@/components/shared/useToast";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  RECENTLY_DELETED_COPY,
  RECENTLY_DELETED_LABEL,
  type RecentlyDeletedRow,
} from "@/lib/recently-deleted";
import { formatDateTime } from "@/lib/utils/format";

function when(value: string): string {
  return formatDateTime(value, "UTC");
}

export function RecentlyDeletedList({
  rows,
  canRestore,
}: {
  rows: RecentlyDeletedRow[];
  canRestore: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [gone, setGone] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const visible = rows.filter((row) => !gone.includes(`${row.type}:${row.id}`));

  async function restore(row: RecentlyDeletedRow) {
    const key = `${row.type}:${row.id}`;
    if (busy) return;
    setBusy(key);
    const result = await restoreRecentlyDeletedAction(row.type, row.id);
    setBusy(null);
    if (result.error || !result.message) {
      toast.error(RECENTLY_DELETED_COPY.failedTitle, result.error ?? RECENTLY_DELETED_COPY.failedTitle);
      return;
    }
    setGone((current) => [...current, key]);
    toast.success(RECENTLY_DELETED_COPY.restoredTitle, result.message);
    router.refresh();
  }

  if (visible.length === 0) {
    return <p className="px-4 py-6 text-sm text-muted">{RECENTLY_DELETED_COPY.empty}</p>;
  }

  return (
    <ul className="divide-y divide-hairline">
      {visible.map((row) => {
        const key = `${row.type}:${row.id}`;
        return (
          <li
            key={key}
            className="flex min-h-11 flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-ink wrap-anywhere">{row.name}</span>
                <Badge tone="neutral">{RECENTLY_DELETED_LABEL[row.type]}</Badge>
              </div>
              <p className="mt-1 text-xs text-muted">
                {RECENTLY_DELETED_COPY.deletedBy}{" "}
                {row.deletedByName ?? RECENTLY_DELETED_COPY.unknownActor} on {when(row.deletedAt)}
              </p>
            </div>
            {canRestore ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="min-h-11 self-start sm:self-auto"
                onClick={() => void restore(row)}
                disabled={busy === key}
                icon={<RotateCcw aria-hidden className="size-4" />}
              >
                {busy === key ? RECENTLY_DELETED_COPY.restoring : RECENTLY_DELETED_COPY.restore}
              </Button>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
