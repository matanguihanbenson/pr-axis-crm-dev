"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArrowRight, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Input";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { useOptimisticSave } from "@/components/shared/useOptimisticSave";
import { useToast } from "@/components/shared/useToast";
import { LeadActions, type LeadActionTarget } from "@/components/client/LeadActions";
import { moveOpportunityAction } from "@/app/(client)/pipeline/actions";
import {
  setOpportunitiesArchivedAction,
  setOpportunitiesDeletedAction,
} from "@/app/(client)/bulk/actions";
import { bulkConfirmSentence, bulkPressLabel } from "@/lib/bulk";
import { DEAL_ACTIONS } from "@/lib/deal-words";
import type { DealOpenStage } from "@/lib/db/deal-overview";
import { toastFailed } from "@/lib/toast";

export type DealActionsCardProps = {
  dealId: string;
  dealTitle: string;
  currentStageId: string;
  currentStageName: string;
  openStages: DealOpenStage[];
  canWrite: boolean;
  closed: boolean;
  followUp?: ReactNode;
  lead?: LeadActionTarget | null;
};

export function DealActionsCard(props: DealActionsCardProps) {
  if (!props.canWrite) {
    return (
      <Card>
        <CardHeader title={DEAL_ACTIONS.title} description={DEAL_ACTIONS.description} />
        <CardBody className="border-t border-hairline">
          <p className="text-sm text-muted">{DEAL_ACTIONS.readOnly}</p>
        </CardBody>
      </Card>
    );
  }
  return <DealActionsEditor {...props} />;
}

function DealActionsEditor({
  dealId,
  dealTitle,
  currentStageId,
  currentStageName,
  openStages,
  followUp,
  lead,
  closed,
}: DealActionsCardProps) {
  const router = useRouter();
  const toast = useToast();
  const [selectedStageId, setSelectedStageId] = useState(currentStageId);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<"archive" | "remove" | null>(null);
  const [busy, setBusy] = useState<"archive" | "remove" | null>(null);

  const move = useOptimisticSave<string, { stageId: string; name: string }>({
    value: currentStageId,
    action: async (nextStageId) => {
      const result = await moveOpportunityAction(dealId, nextStageId);
      return result.error
        ? { error: result.error }
        : { error: null, value: nextStageId };
    },
    loading: DEAL_ACTIONS.movingToast,
    onSuccess: (_value, args) => {
      setError(null);
      toast.success(DEAL_ACTIONS.stageChanged, `${dealTitle} moved to ${args.name}.`);
      router.refresh();
    },
    onError: (message) => {
      setSelectedStageId(currentStageId);
      setError(message);
      toast.show(toastFailed("move the deal", message));
    },
  });

  const stageOptions = openStages.map((stage) => ({ value: stage.id, label: stage.name }));
  const shownStageId = move.isPending ? move.value : selectedStageId;
  const shownStage = openStages.find((stage) => stage.id === shownStageId);
  const targetStage = openStages.find((stage) => stage.id === selectedStageId);
  const canMove =
    !closed &&
    openStages.length > 1 &&
    Boolean(targetStage) &&
    targetStage?.id !== currentStageId;

  async function runClose(kind: "archive" | "remove") {
    setError(null);
    setBusy(kind);
    try {
      const result =
        kind === "archive"
          ? await setOpportunitiesArchivedAction({ ids: [dealId], archived: true })
          : await setOpportunitiesDeletedAction({ ids: [dealId], deleted: true });
      if (result.error || result.changed === 0) {
        const message = result.error ?? "The deal could not be changed. Try again.";
        setError(message);
        toast.show(
          toastFailed(kind === "archive" ? "archive the deal" : "remove the deal", message),
        );
        return;
      }
      toast.success(
        kind === "archive" ? "Deal archived" : "Deal removed",
        kind === "archive"
          ? "1 deal archived."
          : "1 deal moved to the bin for 30 days.",
      );
      router.push("/pipeline");
      router.refresh();
    } catch {
      const message = "The deal could not be changed. Try again.";
      setError(message);
      toast.show(
        toastFailed(kind === "archive" ? "archive the deal" : "remove the deal", message),
      );
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <Card>
        <CardHeader title={DEAL_ACTIONS.title} description={DEAL_ACTIONS.description} />
        <CardBody className="space-y-4 border-t border-hairline">
          {!closed && openStages.length > 1 ? (
            <section className="space-y-2">
              <h3 className="text-sm font-semibold text-ink">{DEAL_ACTIONS.stageTitle}</h3>
              <p className="text-sm text-muted">
                Current stage: {shownStage?.name ?? currentStageName}
              </p>
              <Select
                label={DEAL_ACTIONS.stageLabel}
                options={stageOptions}
                value={shownStageId}
                onChange={(value) => {
                  setError(null);
                  setSelectedStageId(value);
                }}
                disabled={move.isPending}
              />
              <Button
                onClick={() => {
                  if (!targetStage) return;
                  setError(null);
                  move.mutate(selectedStageId, {
                    stageId: targetStage.id,
                    name: targetStage.name,
                  });
                }}
                disabled={!canMove || move.isPending}
                isLoading={move.isPending}
                icon={<ArrowRight aria-hidden className="size-4" />}
              >
                {DEAL_ACTIONS.move}
              </Button>
            </section>
          ) : null}

          {followUp ? <div className="border-t border-hairline pt-1">{followUp}</div> : null}

          {!closed && lead ? (
            <section className="space-y-2 border-t border-hairline pt-3">
              <h3 className="text-sm font-semibold text-ink">{DEAL_ACTIONS.leadTitle}</h3>
              <LeadActions leads={[lead]} hideEdit />
            </section>
          ) : null}

          <section className="space-y-2 border-t border-hairline pt-3">
            <h3 className="text-sm font-semibold text-ink">{DEAL_ACTIONS.archiveTitle}</h3>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setError(null);
                  setConfirm("archive");
                }}
                disabled={busy !== null}
                icon={<Archive aria-hidden className="size-4" />}
              >
                {DEAL_ACTIONS.archive}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setError(null);
                  setConfirm("remove");
                }}
                disabled={busy !== null}
                icon={<Trash2 aria-hidden className="size-4" />}
              >
                {DEAL_ACTIONS.remove}
              </Button>
            </div>
          </section>

          {error ? (
            <p role="alert" className="text-sm wrap-anywhere text-danger">
              {error}
            </p>
          ) : null}
        </CardBody>
      </Card>

      <ConfirmDialog
        open={confirm !== null}
        title={confirm ? bulkPressLabel(confirm, "deal", 1) : ""}
        description={confirm ? bulkConfirmSentence(confirm, "deal", 1) : ""}
        confirmLabel={confirm ? bulkPressLabel(confirm, "deal", 1) : ""}
        destructive={confirm === "remove"}
        onClose={() => setConfirm(null)}
        onConfirm={async () => {
          if (confirm) await runClose(confirm);
        }}
      />
    </>
  );
}
