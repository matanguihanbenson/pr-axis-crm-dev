import { History } from "lucide-react";
import { EmptyState } from "@/components/shared/EmptyState";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import type { HistoryEntry } from "@/lib/record-history";
import { formatDateTime } from "@/lib/utils/format";

export function RecordHistoryCard({
  title,
  description,
  emptyTitle,
  entries,
  timeZone,
}: {
  title: string;
  description: string;
  emptyTitle: string;
  entries: HistoryEntry[];
  timeZone: string;
}) {
  return (
    <Card>
      <CardHeader
        title={title}
        icon={<History className="size-4" aria-hidden />}
        description={description}
      />
      <CardBody className="border-t border-hairline">
        {entries.length === 0 ? (
          <EmptyState compact icon={History} title={emptyTitle} />
        ) : (
          <ul className="divide-y divide-hairline">
            {entries.map((entry) => (
              <li key={entry.key} className="py-2">
                <p
                  className={`text-sm ${entry.tone === "danger" ? "text-danger" : "text-ink"}`}
                >
                  {entry.title}
                </p>
                {entry.detail ? (
                  <p className="mt-0.5 text-xs tabular-nums text-muted wrap-anywhere">
                    {entry.detail}
                  </p>
                ) : null}
                <p className="mt-0.5 text-xs tabular-nums text-muted">
                  {formatDateTime(entry.at, timeZone)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}
