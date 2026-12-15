"use client";

import { useState } from "react";
import { RowActions } from "@/components/shared/RowActions";
import type { Project } from "@/lib/db/projects";
import { ProjectDialog } from "./ProjectDialog";

/** The row actions for one project: open its page or edit it in the dialog. */
export function ProjectRowActions({
  project,
  currency,
}: {
  project: Project;
  currency: string | null;
}) {
  const [editOpen, setEditOpen] = useState(false);

  return (
    <>
      <RowActions
        name={project.name}
        items={[
          { label: "Open project", icon: "view", href: `/projects/${project.id}` },
          { label: "Edit project", icon: "edit", onSelect: () => setEditOpen(true) },
        ]}
      />
      <ProjectDialog
        project={project}
        currency={currency}
        open={editOpen}
        onOpenChange={setEditOpen}
      />
    </>
  );
}
