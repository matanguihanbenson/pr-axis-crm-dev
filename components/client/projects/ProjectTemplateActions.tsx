"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { applyProjectTemplateAction } from "@/app/(client)/projects/actions";
import {
  PROJECT_TEMPLATES,
  PROJECT_TEMPLATE_COPY,
  type ProjectTemplate,
} from "@/lib/project-templates";
import { toastFailed } from "@/lib/toast";

/**
 * The three ready-made task lists on an empty project. Each action confirms
 * first, because it adds several rows at once.
 */
export function ProjectTemplateActions({ projectId }: { projectId: string }) {
  const router = useRouter();
  const toast = useToast();
  const [selected, setSelected] = useState<ProjectTemplate | null>(null);

  async function addSteps(template: ProjectTemplate) {
    const result = await applyProjectTemplateAction(projectId, template.id);
    if (result.error) {
      toast.show(toastFailed("add the project steps", result.error));
      router.refresh();
      return;
    }
    toast.success(
      PROJECT_TEMPLATE_COPY.addedTitle,
      PROJECT_TEMPLATE_COPY.addedMessage(result.added ?? template.steps.length),
    );
    router.refresh();
  }

  return (
    <div className="flex min-w-0 flex-col gap-3 p-4">
      <p className="text-sm text-muted">No task is linked to this project yet.</p>
      <div className="flex min-w-0 flex-wrap gap-2">
        {PROJECT_TEMPLATES.map((template) => (
          <Button
            key={template.id}
            variant="secondary"
            size="sm"
            className="min-h-11 h-auto whitespace-normal text-left"
            onClick={() => setSelected(template)}
          >
            {template.actionLabel}
          </Button>
        ))}
      </div>
      {selected ? (
        <ConfirmDialog
          open
          title={selected.confirmTitle}
          description={PROJECT_TEMPLATE_COPY.confirmDescription(selected)}
          confirmLabel={PROJECT_TEMPLATE_COPY.confirmLabel}
          destructive={false}
          onConfirm={() => addSteps(selected)}
          onClose={() => setSelected(null)}
        />
      ) : null}
    </div>
  );
}
