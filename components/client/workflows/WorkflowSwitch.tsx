"use client";

import { OptimisticSwitch } from "@/components/shared/OptimisticSwitch";
import { saveWorkflowEnabledAction } from "@/app/(client)/workflows/actions";
import { WORKFLOW_COPY } from "@/lib/workflows";
import type { ToastInput } from "@/lib/toast";

/**
 * One workflow's own switch. The server action writes its key in
 * tenants.workflow_switches; the shared master switch still wins over it.
 */
export function WorkflowSwitch({
  workflowId,
  name,
  on,
  disabled = false,
  disabledReason,
  scheduledInN8n = false,
}: {
  workflowId: string;
  name: string;
  on: boolean;
  disabled?: boolean;
  disabledReason?: string;
  scheduledInN8n?: boolean;
}) {
  return (
    <OptimisticSwitch
      label={`Turn ${name} on or off`}
      value={on}
      disabled={disabled}
      disabledReason={disabledReason}
      save={async (next) => {
        const result = await saveWorkflowEnabledAction(workflowId, next);
        return { enabled: result.enabled, error: result.error };
      }}
      successToast={(next): ToastInput =>
        next
          ? {
              type: "success",
              title: WORKFLOW_COPY.workflowOnTitle,
              message: `${name} is on. ${WORKFLOW_COPY.workflowOnMessage}`,
            }
          : {
              type: "success",
              title: WORKFLOW_COPY.workflowOffTitle,
              message: `${name} is off. ${
                scheduledInN8n
                  ? WORKFLOW_COPY.n8nWorkflowOffMessage
                  : WORKFLOW_COPY.workflowOffMessage
              }`,
            }
      }
    />
  );
}
