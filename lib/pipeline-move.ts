import type { Opportunity, OpportunityCard, PipelineStage } from "@/lib/db/types";

export const DEAL_MOVE_COPY = {
  saving: "Saving...",
  failed: "That deal did not move. Try again.",
  menuLabel: "Move to stage",
  foreignDeal: "That deal is not in this business.",
  foreignStage: "That stage is not in this business.",
  otherPipeline: "That stage is not in this deal's pipeline.",
  closedStage: "That stage is not open for a move.",
} as const;

export type MoveStageChoice = {
  id: string;
  label: string;
  isCurrent: boolean;
  closes: "won" | "lost" | null;
  disabled: boolean;
};

/** Every stage gets a row, including the current stage and the closed stages. */
export function moveStageChoices(
  stages: Array<Pick<PipelineStage, "id" | "name" | "is_won" | "is_lost">>,
  currentStageId: string,
  options: { canClose: boolean },
): MoveStageChoice[] {
  return stages.map((stage) => {
    const closes = stage.is_won ? "won" : stage.is_lost ? "lost" : null;
    return {
      id: stage.id,
      label: stage.name,
      isCurrent: stage.id === currentStageId,
      closes,
      disabled: stage.id === currentStageId || (closes !== null && !options.canClose),
    };
  });
}

export function dealMoveRefusal(scope: {
  deal: { pipeline_id: string } | null;
  stage: { pipeline_id: string; is_won: boolean; is_lost: boolean } | null;
}): string | null {
  if (!scope.deal) return DEAL_MOVE_COPY.foreignDeal;
  if (!scope.stage) return DEAL_MOVE_COPY.foreignStage;
  if (scope.stage.pipeline_id !== scope.deal.pipeline_id) return DEAL_MOVE_COPY.otherPipeline;
  if (scope.stage.is_won || scope.stage.is_lost) return DEAL_MOVE_COPY.closedStage;
  return null;
}

/** The instant move: only the stage column changes until the server answers. */
export function optimisticDealMove(
  cards: OpportunityCard[],
  moves: Record<string, string>,
): OpportunityCard[] {
  let changed = false;
  const next = cards.map((card) => {
    const stageId = moves[card.id];
    if (!stageId || stageId === card.stage_id) return card;
    changed = true;
    return { ...card, stage_id: stageId };
  });
  return changed ? next : cards;
}

/** Put the server's saved row into the board, keeping the contact and card facts. */
export function applyDealMove(cards: OpportunityCard[], saved: Opportunity): OpportunityCard[] {
  return cards.map((card) => (card.id === saved.id ? { ...card, ...saved } : card));
}

/** A failed move puts the exact previous card back in its old column. */
export function restoreDealMove(
  cards: OpportunityCard[],
  previous: OpportunityCard,
): OpportunityCard[] {
  return cards.map((card) => (card.id === previous.id ? previous : card));
}
