"use client";

import { OptimisticSwitch } from "@/components/shared/OptimisticSwitch";
import { saveWorkflowsEnabledAction } from "@/app/(client)/workflows/actions";
import { WORKFLOW_COPY } from "@/lib/workflows";
import type { ToastInput } from "@/lib/toast";

/**
 * The one owner switch for all workflows. It writes the shared
 * tenants.workflows_paused flag that the workflow triggers and daily job read.
 */
export function WorkflowsSwitch({ paused }: { paused: boolean }) {
  return (
    <div className="flex min-h-11 flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-ink">
          {paused ? "Off" : "On"}
        </p>
        <p className="text-xs wrap-anywhere text-muted">{WORKFLOW_COPY.switchHint}</p>
      </div>
      <OptimisticSwitch
        label={WORKFLOW_COPY.switchLabel}
        value={!paused}
        save={async (next) => {
          const result = await saveWorkflowsEnabledAction(next);
          return { enabled: result.enabled, error: result.error };
        }}
        successToast={(next): ToastInput =>
          next
            ? {
                type: "success",
                title: WORKFLOW_COPY.switchOnTitle,
                message: WORKFLOW_COPY.switchOnMessage,
              }
            : {
                type: "success",
                title: WORKFLOW_COPY.switchOffTitle,
                message: WORKFLOW_COPY.switchOffMessage,
              }
        }
      />
    </div>
  );
}
