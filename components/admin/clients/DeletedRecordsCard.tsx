"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArchiveRestore } from "lucide-react";
import { restoreDeletedRecord } from "@/app/(admin)/admin/clients/actions";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { EmptyState } from "@/components/shared/EmptyState";
import { useToast } from "@/components/shared/useToast";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import {
  DELETED_RECORD_LABEL,
  type DeletedRecord,
} from "@/lib/deleted-records";
import { TOAST_COPY, toastFailed } from "@/lib/toast";
import { formatDateTime } from "@/lib/utils/format";

export function DeletedRecordsCard({
  tenantId,
  records,
}: {
  tenantId: string;
  records: DeletedRecord[];
}) {
  const router = useRouter();
  const toast = useToast();
  const [selected, setSelected] = useState<DeletedRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function restore(record: DeletedRecord) {
    startTransition(async () => {
      setError(null);
      const result = await restoreDeletedRecord(tenantId, record.recordType, record.recordId);
      if (result.error) {
        setError(result.error);
        toast.show(toastFailed("restore the record", result.error));
        return;
      }
      toast.show(TOAST_COPY.recordRestored(result.name ?? record.name));
      setSelected(null);
      router.refresh();
    });
  }

  if (records.length === 0) {
    return (
      <EmptyState
        icon={ArchiveRestore}
        title="No deleted records"
        description="A deleted contact, note, appointment, form, or form submission appears here and can be restored."
      />
    );
  }

  return (
    <Card>
      <CardBody className="space-y-3">
        {error ? (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        ) : null}

        <ul className="divide-y divide-hairline">
          {records.map((record) => (
            <li
              key={`${record.recordType}-${record.recordId}`}
              className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="neutral">{DELETED_RECORD_LABEL[record.recordType]}</Badge>
                  <p className="text-sm text-ink">{record.name}</p>
                </div>
                <p className="mt-1 text-xs text-muted">
                  Deleted {formatDateTime(record.deletedAt)} by{" "}
                  {record.deletedBy ?? "an account with no recorded actor"}
                </p>
              </div>
              <Button variant="secondary" size="sm" disabled={pending} onClick={() => setSelected(record)}>
                Restore
              </Button>
            </li>
          ))}
        </ul>
      </CardBody>

      <ConfirmDialog
        open={selected !== null}
        title={`Restore ${selected?.name ?? "this record"}?`}
        description={`Restore ${selected?.name ?? "this record"}? It will appear again in the account.`}
        confirmLabel="Restore record"
        destructive={false}
        onClose={() => setSelected(null)}
        onConfirm={() => {
          if (selected) restore(selected);
        }}
      />
    </Card>
  );
}
