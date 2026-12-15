"use client";

import { useState } from "react";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { useSelection } from "@/components/shared/DataTableSelection";
import { Button } from "@/components/ui/Button";
import {
  bulkConfirmSentence,
  bulkCountWord,
  bulkPastTense,
  bulkPressLabel,
  bulkProgressLine,
  bulkRefusedSentence,
  bulkStoppedSentence,
  type BulkAction,
  type BulkNoun,
  type BulkOutcome,
} from "@/lib/bulk";

export type BulkProgress = { action: BulkAction; done: number; total: number } | null;

/** The one bar for rows selected on Leads or Contacts. */
export function BulkActionBar({
  noun,
  onRun,
}: {
  noun: Extract<BulkNoun, "contact" | "lead">;
  onRun: (
    action: BulkAction,
    ids: string[],
    onProgress: (progress: BulkProgress) => void,
  ) => Promise<BulkOutcome>;
}) {
  const { selected, clear } = useSelection();
  const [confirming, setConfirming] = useState<BulkAction | null>(null);
  const [progress, setProgress] = useState<BulkProgress>(null);
  const [result, setResult] = useState<string | null>(null);
  const count = selected.size;
  const busy = progress !== null;

  async function run(action: BulkAction) {
    const ids = [...selected];
    if (ids.length === 0) return;
    setResult(null);
    setProgress({ action, done: 0, total: ids.length });
    const outcome = await onRun(action, ids, setProgress);
    setProgress(null);
    if (outcome.error) {
      const notChanged = Math.max(0, ids.length - outcome.changed);
      setResult(`${bulkStoppedSentence(action, noun, outcome.changed, notChanged)} ${outcome.error}`);
    } else if (outcome.refused > 0) {
      const changedLine =
        outcome.changed > 0 ? `${bulkPastTense(action, noun, outcome.changed)} ` : "";
      setResult(`${changedLine}${bulkRefusedSentence(noun, outcome.refused)}`);
    } else {
      setResult(bulkPastTense(action, noun, outcome.changed));
    }
    clear();
  }

  if (!progress && !result && count === 0 && !confirming) return null;

  return (
    <div className="space-y-2 px-4 py-3">
      {progress ? (
        <p role="status" aria-live="polite" className="text-sm text-ink">
          {bulkProgressLine(progress.action, noun, progress.done, progress.total)}
        </p>
      ) : null}
      {result ? (
        <p role="status" aria-live="polite" className="text-sm text-muted">
          {result}
        </p>
      ) : null}
      {count > 0 ? (
        <div className="flex flex-wrap items-center gap-2 rounded-card border border-hairline bg-surface px-4 py-3">
          <p className="text-sm font-medium text-ink">
            {count} {bulkCountWord(noun, count)} selected
          </p>
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() => setConfirming("archive")}
          >
            Archive
          </Button>
          <Button
            size="sm"
            variant="danger"
            disabled={busy}
            onClick={() => setConfirming("remove")}
          >
            Remove
          </Button>
          <button
            type="button"
            className="touch-target ml-auto text-xs text-accent hover:underline disabled:opacity-60"
            disabled={busy}
            onClick={clear}
          >
            Clear selection
          </button>
        </div>
      ) : null}
      {confirming ? (
        <ConfirmDialog
          open
          title={bulkPressLabel(confirming, noun, count)}
          description={bulkConfirmSentence(confirming, noun, count)}
          confirmLabel={bulkPressLabel(confirming, noun, count)}
          destructive={confirming === "remove"}
          onClose={() => setConfirming(null)}
          onConfirm={() => run(confirming)}
        />
      ) : null}
    </div>
  );
}
