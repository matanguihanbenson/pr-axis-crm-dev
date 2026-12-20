export const DEAL_ACTIONS = {
  title: "Actions",
  description: "Change the stage, update the follow-up or close the deal.",
  stageTitle: "Stage",
  stageLabel: "Stage",
  move: "Move deal",
  movingToast: "Moving the deal...",
  stageChanged: "Stage changed",
  readOnly: "You can read this deal but you cannot change it.",
  leadTitle: "Lead status",
  archiveTitle: "Archive or remove",
  archive: "Archive",
  remove: "Remove",
  archivingToast: "Archiving the deal...",
  removingToast: "Removing the deal...",
} as const;

export const DEAL_ACTION_EMPTY = {
  noTask: "No open tasks for this deal yet.",
  noVisit: "No visits are linked to this contact yet.",
  noActivity: "No activity is recorded for this deal yet.",
} as const;
