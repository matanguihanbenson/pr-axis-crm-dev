import { ArchiveRestore } from "lucide-react";
import { EmptyState } from "@/components/shared/EmptyState";
import { Card, CardBody } from "@/components/ui/Card";
import {
  DELETED_RECORD_LABEL,
  DELETED_RECORD_TYPES,
  type DeletedRecordCounts,
} from "@/lib/db/deleted-records";

/**
 * D-312. The staff face counts what was deleted. The content is the client's,
 * and the client restores it from its own Trash, so no row is listed here.
 */
export function DeletedRecordsCard({ counts }: { counts: DeletedRecordCounts }) {
  if (counts.total === 0) {
    return (
      <EmptyState
        icon={ArchiveRestore}
        title="No deleted records"
        description="Deleted contacts, notes, appointments and forms are counted here for the last 30 days."
      />
    );
  }

  const parts = DELETED_RECORD_TYPES.filter((type) => counts.byType[type] > 0).map(
    (type) => `${counts.byType[type]} ${DELETED_RECORD_LABEL[type].toLowerCase()}`,
  );

  return (
    <Card>
      <CardBody className="space-y-3">
        <p className="text-sm text-ink">
          {parts.join(", ")} were deleted in the last 30 days.
        </p>
        <p className="text-xs text-muted">
          The content is not kept for staff. The client restores a deleted record from its own Trash.
        </p>
      </CardBody>
    </Card>
  );
}
