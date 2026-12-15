"use client";

import { useRouter } from "next/navigation";
import { Select } from "@/components/ui/Input";
import { useOptimisticMutation } from "@/components/shared/useOptimisticMutation";
import { useToast } from "@/components/shared/useToast";
import { updateProjectStageAction } from "@/app/(client)/projects/actions";
import {
  PROJECT_STAGE_OPTIONS,
  projectStageLabel,
  type ProjectStage,
} from "@/lib/projects";
import { toastNotSaved } from "@/lib/toast";

/** The stage control on a row or page. The change saves at once. */
export function ProjectStageSelect({
  projectId,
  name,
  stage,
  hideLabel = false,
}: {
  projectId: string;
  name: string;
  stage: ProjectStage;
  hideLabel?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const { value, isPending, mutate } = useOptimisticMutation<ProjectStage, { name: string }>({
    value: stage,
    action: async (next) => {
      const result = await updateProjectStageAction(projectId, next);
      return { error: result.error, value: result.stage ?? next };
    },
    onSuccess: (next, args) => {
      toast.success("Stage changed", `${args.name} moved to ${projectStageLabel(next)}.`);
      router.refresh();
    },
    onError: (_error, args, next) => {
      toast.show(toastNotSaved(() => mutate(next, args)));
    },
  });

  return (
    <Select
      label="Stage"
      isLabelHidden={hideLabel}
      size="sm"
      value={value}
      disabled={isPending}
      options={PROJECT_STAGE_OPTIONS.map((option) => ({ value: option.value, label: option.label }))}
      onChange={(next) => {
        if (next === value) return;
        mutate(next as ProjectStage, { name });
      }}
    />
  );
}
