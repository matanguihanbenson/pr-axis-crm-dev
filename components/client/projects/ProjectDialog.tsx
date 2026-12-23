"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus } from "lucide-react";
import { DateInput } from "@astryxdesign/core/DateInput";
import type { ISODateString } from "@astryxdesign/core/Calendar";
import { NumberInput } from "@astryxdesign/core/NumberInput";
import { Modal } from "@/components/shared/Modal";
import { SearchablePicker } from "@/components/shared/SearchablePicker";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/Input";
import {
  applyProjectTemplateAction,
  createProjectAction,
  searchProjectCompanies,
  searchProjectContacts,
  updateProjectAction,
} from "@/app/(client)/projects/actions";
import type { Project } from "@/lib/db/projects";
import {
  PROJECT_STAGE_OPTIONS,
  projectStageLabel,
  type ProjectDefaults,
  type ProjectStage,
} from "@/lib/projects";
import {
  PROJECT_TEMPLATE_COPY,
  PROJECT_TEMPLATE_OPTIONS,
  getProjectTemplate,
  isProjectTemplateId,
  type ProjectTemplateId,
} from "@/lib/project-templates";
import { toastFailed } from "@/lib/toast";

type CompanyChoice = { id: string; label: string };
type ContactChoice = { id: string; label: string; description?: string };

const NO_COMPANY: CompanyChoice = { id: "", label: "No company" };
const NO_CONTACT: ContactChoice = { id: "", label: "No person" };

function placed(value: string | null | undefined): string {
  return value ?? "";
}

/**
 * One dialog for a new project and an edited one. A company and a person are
 * optional, so clearing either one saves the project with no link. The dialog
 * can open from its own button or from a parent that controls the open state.
 */
export function ProjectDialog({
  project,
  defaults,
  currency,
  open: controlledOpen,
  onOpenChange,
  triggerLabel,
  triggerVariant,
  triggerSize = "sm",
  triggerIcon,
}: {
  project?: Project | null;
  defaults?: ProjectDefaults;
  currency: string | null;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  triggerLabel?: string;
  triggerVariant?: "primary" | "secondary" | "ghost";
  triggerSize?: "sm" | "md" | "lg";
  triggerIcon?: ReactNode;
}) {
  const router = useRouter();
  const toast = useToast();
  const editing = Boolean(project);
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = onOpenChange ?? setInternalOpen;
  const hasExternalTrigger = controlledOpen !== undefined || onOpenChange !== undefined;

  function initialForm() {
    if (project) {
      return {
        name: project.name,
        company: project.companyId
          ? { id: project.companyId, label: project.companyName ?? "Company" }
          : null,
        contact: project.contactId
          ? { id: project.contactId, label: project.contactName ?? "Person" }
          : null,
        value: project.valueCents == null ? null : project.valueCents / 100,
        startDate: placed(project.startDate),
        dueDate: placed(project.dueDate),
        stage: project.stage,
        notes: project.notes ?? "",
        estimatedHours: project.estimatedMinutes == null ? null : project.estimatedMinutes / 60,
        template: "none" as ProjectTemplateId,
      };
    }
    return {
      name: defaults?.name ?? "",
      company: defaults?.company ?? null,
      contact: defaults?.contact ?? null,
      value: defaults?.value ?? null,
      startDate: placed(defaults?.startDate),
      dueDate: placed(defaults?.dueDate),
      stage: defaults?.stage ?? ("plan" as ProjectStage),
      notes: defaults?.notes ?? "",
      estimatedHours: null as number | null,
      template: "none" as ProjectTemplateId,
    };
  }

  const [form, setForm] = useState(initialForm);
  const [error, setError] = useState<string | null>(null);
  const [partial, setPartial] = useState<{
    projectId: string;
    templateId: ProjectTemplateId;
    error: string | null;
  } | null>(null);
  const [pending, setPending] = useState(false);

  function close() {
    if (pending) return;
    setOpen(false);
    setError(null);
    setPartial(null);
    setForm(initialForm());
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (partial) return;
    setError(null);
    const name = form.name.trim();
    if (!name) {
      setError("Add a name for this project.");
      return;
    }
    if (form.value != null && form.value < 0) {
      setError("Enter a value of zero or more.");
      return;
    }
    if (form.estimatedHours != null && form.estimatedHours <= 0) {
      setError("Enter an estimate above zero.");
      return;
    }
    if (form.startDate && form.dueDate && form.dueDate < form.startDate) {
      setError("The due date must be on or after the start date.");
      return;
    }

    const payload = {
      name,
      companyId: form.company?.id || null,
      contactId: form.contact?.id || null,
      valueCents: form.value == null ? null : Math.round(form.value * 100),
      startDate: form.startDate || null,
      dueDate: form.dueDate || null,
      stage: form.stage,
      notes: form.notes.trim() || null,
      estimatedMinutes:
        form.estimatedHours == null ? null : Math.max(1, Math.round(form.estimatedHours * 60)),
      template: form.template,
    };

    setPending(true);
    try {
      const result = project
        ? await updateProjectAction(project.id, payload)
        : await createProjectAction(payload);
      if (result.error) {
        setError(result.error);
        toast.show(toastFailed(project ? "update the project" : "add the project", result.error));
        return;
      }
      if (!project && result.tasksFailed && result.id && form.template !== "none") {
        setPartial({
          projectId: result.id,
          templateId: form.template,
          error: null,
        });
        toast.show(toastFailed("add the project steps", PROJECT_TEMPLATE_COPY.partial));
        router.refresh();
        return;
      }
      const added = result.tasksAdded ?? 0;
      toast.success(
        project ? "Project updated" : "Project added",
        project
          ? `${name} was updated.`
          : added > 0
            ? `${name} was added with ${added} tasks.`
            : `${name} was added.`,
      );
      setOpen(false);
      setError(null);
      setPartial(null);
      setForm(initialForm());
      if (!project && result.id && form.template !== "none") {
        router.push(`/projects/${result.id}`);
      } else {
        router.refresh();
      }
    } finally {
      setPending(false);
    }
  }

  async function retrySteps() {
    if (!partial || pending) return;
    setPartial((current) => (current ? { ...current, error: null } : current));
    setPending(true);
    try {
      const result = await applyProjectTemplateAction(partial.projectId, partial.templateId);
      if (result.error) {
        setPartial((current) => (current ? { ...current, error: result.error } : current));
        toast.show(toastFailed("add the project steps", result.error));
        return;
      }
      toast.success(
        PROJECT_TEMPLATE_COPY.addedTitle,
        PROJECT_TEMPLATE_COPY.addedMessage(result.added ?? 0),
      );
      setOpen(false);
      setError(null);
      setPartial(null);
      setForm(initialForm());
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  const label = triggerLabel ?? (project ? "Edit project" : "Add project");
  const icon = triggerIcon ?? (project ? <Pencil aria-hidden className="size-4" /> : <Plus aria-hidden className="size-4" />);
  const chosenTemplate = getProjectTemplate(form.template);

  return (
    <>
      {hasExternalTrigger ? null : (
        <Button
          variant={triggerVariant ?? (project ? "secondary" : "primary")}
          size={triggerSize}
          icon={icon}
          onClick={() => setOpen(true)}
        >
          {label}
        </Button>
      )}

      <Modal
        open={open}
        onClose={close}
        title={project ? "Edit project" : "Add a project"}
        description="The work, where it stands and when it is due."
        width="38.75rem"
        footer={
          partial ? (
            <>
              <Button variant="ghost" onClick={close} disabled={pending}>
                Close
              </Button>
              <Button type="button" variant="primary" onClick={retrySteps} disabled={pending}>
                {pending ? "Saving" : PROJECT_TEMPLATE_COPY.retry}
              </Button>
            </>
          ) : (
            <>
              <Button variant="ghost" onClick={close} disabled={pending}>
                Cancel
              </Button>
              <Button type="submit" form="project-form" variant="primary" disabled={pending}>
                {pending ? "Saving" : project ? "Save changes" : "Add project"}
              </Button>
            </>
          )
        }
      >
        <form id="project-form" onSubmit={submit} className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
          {partial ? (
            <div role="alert" className="space-y-1 sm:col-span-2">
              <p className="text-sm wrap-anywhere text-warn">{PROJECT_TEMPLATE_COPY.partial}</p>
              {partial.error ? (
                <p className="text-xs wrap-anywhere text-danger">{partial.error}</p>
              ) : null}
            </div>
          ) : null}
          <Input
            label="Project name"
            value={form.name}
            onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
            placeholder="Website build"
            maxLength={200}
            required
            className="sm:col-span-2"
          />

          {!project ? (
            <Select
              label={PROJECT_TEMPLATE_COPY.label}
              value={form.template}
              options={PROJECT_TEMPLATE_OPTIONS}
              hint={
                chosenTemplate
                  ? PROJECT_TEMPLATE_COPY.selectedHint(chosenTemplate)
                  : PROJECT_TEMPLATE_COPY.hint
              }
              onChange={(value) =>
                setForm((current) => ({
                  ...current,
                  template: isProjectTemplateId(value) ? value : "none",
                }))
              }
              disabled={partial !== null}
              className="sm:col-span-2"
            />
          ) : null}

          <SearchablePicker<CompanyChoice>
            label="Company"
            placeholder="No company"
            value={form.company}
            load={searchProjectCompanies}
            emptyOption={NO_COMPANY}
            onSelect={(choice) =>
              setForm((current) => ({
                ...current,
                company: choice.id ? { id: choice.id, label: choice.label } : null,
              }))
            }
            hint="Optional. Link the work to a company."
          />

          <SearchablePicker<ContactChoice>
            label="Person"
            placeholder="No person"
            value={form.contact}
            load={searchProjectContacts}
            emptyOption={NO_CONTACT}
            onSelect={(choice) =>
              setForm((current) => ({
                ...current,
                contact: choice.id
                  ? { id: choice.id, label: choice.label, description: choice.description }
                  : null,
              }))
            }
            hint="Optional. Link the work to a person."
          />

          <NumberInput
            label="Value"
            min={0}
            step={0.01}
            hasClear
            value={form.value}
            onChange={(value) => setForm((current) => ({ ...current, value }))}
            placeholder="Optional"
            description={currency ? `In ${currency}. Optional.` : "Optional."}
          />

          <NumberInput
            label="Estimated hours"
            min={0}
            step={0.5}
            hasClear
            value={form.estimatedHours}
            onChange={(value) => setForm((current) => ({ ...current, estimatedHours: value }))}
            placeholder="Optional"
            description="Optional. The hours you expect the job to take."
          />

          <Select
            label="Stage"
            value={form.stage}
            options={PROJECT_STAGE_OPTIONS.map((option) => ({ value: option.value, label: option.label }))}
            onChange={(value) =>
              setForm((current) => ({ ...current, stage: value as ProjectStage }))
            }
          />

          <DateInput
            label="Start date"
            value={(form.startDate || undefined) as ISODateString | undefined}
            onChange={(value) => setForm((current) => ({ ...current, startDate: value ?? "" }))}
            hasClear
          />

          <DateInput
            label="Due date"
            value={(form.dueDate || undefined) as ISODateString | undefined}
            onChange={(value) => setForm((current) => ({ ...current, dueDate: value ?? "" }))}
            hasClear
          />

          <Textarea
            label="Notes"
            value={form.notes}
            onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))}
            maxLength={4000}
            rows={3}
            className="sm:col-span-2"
          />

          {error ? (
            <p role="alert" className="text-xs text-danger sm:col-span-2">
              {error}
            </p>
          ) : null}
        </form>
      </Modal>
    </>
  );
}

/** The stage words for a toast, kept here so the component and action agree. */
export function changedStageWords(stage: ProjectStage): string {
  return projectStageLabel(stage);
}
