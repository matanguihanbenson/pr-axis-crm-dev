"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  Pencil,
  Plus,
  Trash2,
  Workflow,
} from "lucide-react";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { EmptyState } from "@/components/shared/EmptyState";
import { Modal } from "@/components/shared/Modal";
import { OptimisticSwitch } from "@/components/shared/OptimisticSwitch";
import { useToast } from "@/components/shared/useToast";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { Input, Select, Textarea } from "@/components/ui/Input";
import {
  createAutomationAction,
  deleteAutomationAction,
  toggleAutomationAction,
  updateAutomationAction,
} from "@/app/(client)/automations/actions";
import {
  AUTOMATION_DEFAULT_VISIT_HOURS,
  AUTOMATION_FORM,
  AUTOMATION_MAX_DELAY_MINUTES,
  AUTOMATION_MAX_STEPS,
  AUTOMATION_MAX_VISIT_HOURS,
  AUTOMATION_NOTE_MAX,
  AUTOMATION_TRIGGER_OPTIONS,
  TEMPLATE_REQUIRED_MESSAGE,
  automationNameTaken,
  automationSummary,
  templateFormValues,
  timingLabel,
  triggerLabel,
  triggerNeedsStage,
  validateAutomationInput,
  type AutomationFormErrors,
  type AutomationStep,
  type AutomationTemplate,
  type AutomationTrigger,
} from "@/lib/automations";
import type { AutomationRunLogEntry } from "@/lib/automation-run-log";
import type { Automation, AutomationStageChoice } from "@/lib/db/automations";
import type { ToastInput } from "@/lib/toast";
import { AutomationRunLog } from "./AutomationRunLog";

type TemplateChoice = { id: string; name: string };

type StepDraft = {
  key: string;
  action: "send_email" | "add_note";
  templateId: string;
  text: string;
};

type FormState = {
  name: string;
  triggerType: AutomationTrigger;
  triggerStageId: string;
  timing: "immediate" | "delay";
  delayMinutes: string;
  visitHoursBefore: string;
  steps: StepDraft[];
};

let stepKey = 0;
function newStepKey() {
  stepKey += 1;
  return `step-${stepKey}`;
}

function draftFrom(
  automation: Automation | null,
  template: AutomationTemplate | null,
): FormState {
  if (template) {
    const values = templateFormValues(template);
    return {
      name: values.name,
      triggerType: values.triggerType,
      triggerStageId: "",
      timing: values.timing,
      delayMinutes: String(values.delayMinutes || 60),
      visitHoursBefore: String(AUTOMATION_DEFAULT_VISIT_HOURS),
      steps: values.steps.map((step) => ({
        key: newStepKey(),
        action: step.action,
        templateId: step.action === "send_email" ? step.templateId : "",
        text: step.action === "add_note" ? step.text : "",
      })),
    };
  }
  if (!automation) {
    return {
      name: "",
      triggerType: "new_lead",
      triggerStageId: "",
      timing: "immediate",
      delayMinutes: "60",
      visitHoursBefore: String(AUTOMATION_DEFAULT_VISIT_HOURS),
      steps: [{ key: newStepKey(), action: "send_email", templateId: "", text: "" }],
    };
  }
  return {
    name: automation.name,
    triggerType: automation.triggerType,
    triggerStageId: automation.triggerStageId ?? "",
    timing: automation.delayMinutes > 0 ? "delay" : "immediate",
    delayMinutes: automation.delayMinutes > 0 ? String(automation.delayMinutes) : "60",
    visitHoursBefore: String(
      automation.visitHoursBefore ?? AUTOMATION_DEFAULT_VISIT_HOURS,
    ),
    steps: automation.steps.map((step) => ({
      key: newStepKey(),
      action: step.action,
      templateId: step.action === "send_email" ? step.templateId : "",
      text: step.action === "add_note" ? step.text : "",
    })),
  };
}

function toSteps(form: FormState): AutomationStep[] {
  return form.steps.map((step) =>
    step.action === "send_email"
      ? { action: "send_email" as const, templateId: step.templateId }
      : { action: "add_note" as const, text: step.text.trim() },
  );
}

function AutomationFormModal({
  automation,
  template,
  templates,
  stages,
  existingAutomations,
  onClose,
}: {
  automation: Automation | null;
  template: AutomationTemplate | null;
  templates: TemplateChoice[];
  stages: AutomationStageChoice[];
  existingAutomations: Automation[];
  onClose: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const editing = Boolean(automation);
  const [form, setForm] = useState<FormState>(() => draftFrom(automation, template));
  const [errors, setErrors] = useState<AutomationFormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function clearError(key: string) {
    setErrors((current) => {
      if (!(key in current)) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  function updateStep(index: number, patch: Partial<StepDraft>) {
    setForm((current) => ({
      ...current,
      steps: current.steps.map((step, stepIndex) =>
        stepIndex === index ? { ...step, ...patch } : step,
      ),
    }));
    clearError(`steps.${index}.templateId`);
    clearError(`steps.${index}.text`);
  }

  function moveStep(index: number, direction: -1 | 1) {
    const target = index + direction;
    setForm((current) => {
      if (target < 0 || target >= current.steps.length) return current;
      const steps = [...current.steps];
      const moved = steps[index];
      if (!moved) return current;
      steps.splice(index, 1);
      steps.splice(target, 0, moved);
      return { ...current, steps };
    });
    setErrors({});
  }

  function removeStep(index: number) {
    setForm((current) => ({
      ...current,
      steps: current.steps.filter((_, stepIndex) => stepIndex !== index),
    }));
    setErrors({});
  }

  function addStep() {
    if (form.steps.length >= AUTOMATION_MAX_STEPS) return;
                setForm((current) => ({
              ...current,
              steps: [
                ...current.steps,
                {
                  key: newStepKey(),
                  action: "add_note",
                  templateId: "",
                  text: "",
                },
              ],
            }));
    clearError("steps");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setSubmitError(null);

    const nextErrors: AutomationFormErrors = {};
    if (form.triggerType === "visit_coming_up") {
      if (!/^\d+$/.test(form.visitHoursBefore.trim())) {
        nextErrors.visitHoursBefore = AUTOMATION_FORM.visitHoursRequired;
      }
    } else if (form.timing === "delay" && !/^\d+$/.test(form.delayMinutes.trim())) {
      nextErrors.delayMinutes = AUTOMATION_FORM.delayRequired;
    }
    const delayMinutes =
      form.triggerType === "visit_coming_up" || form.timing === "immediate"
        ? 0
        : form.delayMinutes.trim() === ""
          ? Number.NaN
          : Number(form.delayMinutes);
    const visitHoursBefore =
      form.visitHoursBefore.trim() === ""
        ? Number.NaN
        : Number(form.visitHoursBefore);

    const payload = {
      name: form.name,
      triggerType: form.triggerType,
      triggerStageId:
        form.triggerType === "deal_stage_changed" ? form.triggerStageId || null : null,
      delayMinutes,
      visitHoursBefore,
      steps: toSteps(form),
    };
    const parsed = validateAutomationInput(payload);
    if (!parsed.ok) {
      setErrors({ ...parsed.errors, ...nextErrors });
      return;
    }
    if (automationNameTaken(parsed.data.name, existingAutomations, automation?.id)) {
      setErrors({ name: AUTOMATION_FORM.duplicateName });
      return;
    }
    setErrors({});

    setPending(true);
    const loadingId = toast.show({
      type: "loading",
      title: AUTOMATION_FORM.saving,
      duration: null,
    });
    try {
      const result = automation
        ? await updateAutomationAction(automation.id, parsed.data)
        : await createAutomationAction(parsed.data);
      if (loadingId) toast.dismiss(loadingId);
      if (result.error) {
        setErrors(result.fieldErrors ?? {});
        setSubmitError(result.error);
        toast.error(editing ? "Automation not updated" : "Automation not saved", result.error);
        return;
      }
      toast.success(
        AUTOMATION_FORM.saved,
        automation ? `${parsed.data.name} was updated.` : `${parsed.data.name} was added.`,
      );
      router.refresh();
      onClose();
    } finally {
      if (loadingId) toast.dismiss(loadingId);
      setPending(false);
    }
  }

  const triggerOptions = AUTOMATION_TRIGGER_OPTIONS.map((option) => ({
    value: option.value,
    label: option.label,
  }));
  const timingOptions = [
    { value: "immediate", label: "Immediately after the trigger" },
    { value: "delay", label: "After a delay in minutes" },
  ];
  const templateOptions = [
    { value: "", label: "Pick a template email" },
    ...templates.map((template) => ({
      value: template.id,
      label: template.name,
    })),
  ];
  const stageOptions = [
    { value: "", label: "Pick a stage" },
    ...stages.map((stage) => ({
      value: stage.id,
      label: `${stage.name} (${stage.pipelineName})`,
    })),
  ];

  return (
    <Modal
      open
      onClose={() => {
        if (!pending) onClose();
      }}
      title={editing ? AUTOMATION_FORM.editTitle : AUTOMATION_FORM.title}
      description={
        template
          ? "This form starts from a template. Pick a template email for each email step, then save."
          : "Pick what starts it, when it runs and what it does in order."
      }
      width="42rem"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={pending} className="min-h-11">
            Cancel
          </Button>
          <Button
            type="submit"
            form="automation-form"
            variant="primary"
            disabled={pending}
            className="min-h-11"
          >
            {pending ? "Saving" : editing ? "Save changes" : "Create automation"}
          </Button>
        </>
      }
    >
      <form id="automation-form" onSubmit={submit} className="grid min-w-0 gap-4">
        {submitError ? (
          <p
            role="alert"
            className="rounded-control border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger"
          >
            {submitError}
          </p>
        ) : null}

        <Input
          label="Name"
          value={form.name}
          onChange={(event) => {
            setForm((current) => ({ ...current, name: event.target.value }));
            clearError("name");
          }}
          placeholder="Welcome new leads"
          maxLength={80}
          error={errors.name}
          required
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label="Trigger"
            options={triggerOptions}
            value={form.triggerType}
            onChange={(value) => {
              setForm((current) => ({
                ...current,
                triggerType: value as AutomationTrigger,
              }));
              clearError("triggerType");
              clearError("triggerStageId");
              clearError("visitHoursBefore");
            }}
            error={errors.triggerType}
          />
          {form.triggerType === "visit_coming_up" ? (
            <Input
              label="Hours before the visit"
              type="text"
              inputMode="numeric"
              value={form.visitHoursBefore}
              onChange={(event) => {
                setForm((current) => ({
                  ...current,
                  visitHoursBefore: event.target.value,
                }));
                clearError("visitHoursBefore");
              }}
              hint={`From 1 hour up to ${AUTOMATION_MAX_VISIT_HOURS} hours (30 days).`}
              error={errors.visitHoursBefore}
            />
          ) : (
            <Select
              label="Timing"
              options={timingOptions}
              value={form.timing}
              onChange={(value) => {
                setForm((current) => ({
                  ...current,
                  timing: value === "delay" ? "delay" : "immediate",
                }));
                clearError("delayMinutes");
              }}
              error={errors.delayMinutes}
            />
          )}
        </div>

        {triggerNeedsStage(form.triggerType) ? (
          <Select
            label="Stage"
            options={stageOptions}
            value={form.triggerStageId}
            onChange={(value) => {
              setForm((current) => ({ ...current, triggerStageId: value }));
              clearError("triggerStageId");
            }}
            error={errors.triggerStageId}
            hint={
              stages.length === 0 && !errors.triggerStageId
                ? "No stages exist for this business yet. Add a stage on the Pipeline page before using this trigger."
                : errors.triggerStageId
                  ? undefined
                  : "Only stages that exist for this business are shown."
            }
          />
        ) : null}

        {form.triggerType !== "visit_coming_up" && form.timing === "delay" ? (
          <Input
            label="Minutes to wait"
            type="text"
            inputMode="numeric"
            value={form.delayMinutes}
            onChange={(event) => {
              setForm((current) => ({ ...current, delayMinutes: event.target.value }));
              clearError("delayMinutes");
            }}
            hint="From 1 minute up to 30 days (43200 minutes)."
            error={errors.delayMinutes}
          />
        ) : null}

        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-medium text-ink">Steps</h3>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              icon={<Plus aria-hidden className="size-4" />}
              onClick={addStep}
              disabled={form.steps.length >= AUTOMATION_MAX_STEPS}
              className="min-h-11"
            >
              Add step
            </Button>
          </div>
          {errors.steps ? (
            <p role="alert" className="text-sm text-danger">
              {errors.steps}
            </p>
          ) : null}

          {form.steps.length === 0 ? (
            <p className="rounded-control border border-dashed border-hairline px-3 py-4 text-sm text-muted">
              Add at least one step before you save.
            </p>
          ) : null}

          {form.steps.map((step, index) => (
            <div
              key={step.key}
              className="rounded-control border border-hairline bg-surface p-3 dark:bg-surface"
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className="text-xs font-medium uppercase tracking-wide text-muted">
                  Step {index + 1}
                </span>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    iconOnly
                    aria-label={`Move step ${index + 1} up`}
                    disabled={index === 0}
                    onClick={() => moveStep(index, -1)}
                    className="min-h-11 min-w-11"
                    icon={<ArrowUp aria-hidden className="size-4" />}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    iconOnly
                    aria-label={`Move step ${index + 1} down`}
                    disabled={index === form.steps.length - 1}
                    onClick={() => moveStep(index, 1)}
                    className="min-h-11 min-w-11"
                    icon={<ArrowDown aria-hidden className="size-4" />}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    iconOnly
                    aria-label={`Remove step ${index + 1}`}
                    onClick={() => removeStep(index)}
                    className="min-h-11 min-w-11"
                    icon={<Trash2 aria-hidden className="size-4" />}
                  />
                </div>
              </div>

              <div className="grid gap-3">
                <Select
                  label="Action"
                  options={[
                    { value: "send_email", label: "Send template email" },
                    { value: "add_note", label: "Add note to the record" },
                  ]}
                  value={step.action}
                  onChange={(value) => {
                    const action = value === "add_note" ? "add_note" : "send_email";
                    updateStep(index, {
                      action,
                      templateId: action === "add_note" ? "" : step.templateId,
                    });
                  }}
                />

                {step.action === "send_email" ? (
                  <Select
                    label="Template email"
                    options={templateOptions}
                    value={step.templateId}
                    onChange={(value) => updateStep(index, { templateId: value })}
                    error={errors[`steps.${index}.templateId`]}
                    hint={
                      !step.templateId && !errors[`steps.${index}.templateId`]
                        ? TEMPLATE_REQUIRED_MESSAGE
                        : undefined
                    }
                  />
                ) : (
                  <Textarea
                    label="Note text"
                    value={step.text}
                    onChange={(event) => updateStep(index, { text: event.target.value })}
                    placeholder="Called and left a message."
                    maxLength={AUTOMATION_NOTE_MAX}
                    error={errors[`steps.${index}.text`]}
                    required
                  />
                )}
              </div>
            </div>
          ))}
        </div>
      </form>
    </Modal>
  );
}

export function AutomationsWorkspace({
  automations,
  stages,
  templates,
  templateNames,
  automationTemplates,
  canWrite,
  initialCreateOpen = false,
  runLog,
  runLogHasMore,
  runLogPage,
  timeZone,
}: {
  automations: Automation[];
  stages: AutomationStageChoice[];
  templates: TemplateChoice[];
  templateNames: Record<string, string>;
  automationTemplates: readonly AutomationTemplate[];
  canWrite: boolean;
  initialCreateOpen?: boolean;
  runLog: AutomationRunLogEntry[];
  runLogHasMore: boolean;
  runLogPage: number;
  timeZone: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [formOpen, setFormOpen] = useState(initialCreateOpen);
  const [editing, setEditing] = useState<Automation | null>(null);
  const [templateForForm, setTemplateForForm] = useState<AutomationTemplate | null>(null);
  const [deleting, setDeleting] = useState<Automation | null>(null);
  const stageNames = Object.fromEntries(stages.map((stage) => [stage.id, stage.name]));

  useEffect(() => {
    if (initialCreateOpen) setFormOpen(true);
  }, [initialCreateOpen]);

  function closeForm() {
    setFormOpen(false);
    setEditing(null);
    setTemplateForForm(null);
    if (initialCreateOpen) router.replace("/automations");
  }

  function openCreate() {
    setEditing(null);
    setTemplateForForm(null);
    setFormOpen(true);
  }

  function openEdit(automation: Automation) {
    setTemplateForForm(null);
    setEditing(automation);
    setFormOpen(true);
  }

  function openTemplate(template: AutomationTemplate) {
    setEditing(null);
    setTemplateForForm(template);
    setFormOpen(true);
  }

  async function confirmDelete() {
    if (!deleting) return;
    const target = deleting;
    const result = await deleteAutomationAction(target.id);
    if (result.error) {
      toast.error("Automation not deleted", result.error);
      return;
    }
    toast.success(AUTOMATION_FORM.deleted, `${target.name} was deleted.`);
    router.refresh();
  }

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">
          Automations run inside this app when their trigger happens.
        </p>
        {canWrite ? (
          <Button
            variant="primary"
            size="sm"
            icon={<Plus aria-hidden className="size-4" />}
            onClick={openCreate}
            className="min-h-11"
          >
            New automation
          </Button>
        ) : null}
      </div>

      <section className="mb-8 space-y-3" aria-labelledby="automation-templates-heading">
        <div>
          <h2 id="automation-templates-heading" className="text-base font-semibold text-ink">
            Templates
          </h2>
          <p className="text-sm text-muted">
            Start from a ready-made automation. Pick a template email and edit anything before you save.
          </p>
        </div>

        {automationTemplates.length === 0 ? (
          <Card>
            <CardBody>
              <p className="text-sm text-muted">
                No templates are available for the triggers and actions your plan allows.
              </p>
            </CardBody>
          </Card>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {automationTemplates.map((template) => (
              <li key={template.id}>
                <Card className="h-full">
                  <CardBody className="flex h-full flex-col gap-3">
                    <div className="space-y-1">
                      <h3 className="text-base font-semibold text-ink">{template.name}</h3>
                      <p className="text-sm text-muted">{template.description}</p>
                    </div>

                    <div className="space-y-1">
                      <p className="text-xs font-medium text-muted">
                        {triggerLabel(template.triggerType)}, {timingLabel(template.delayMinutes).toLowerCase()}
                      </p>
                      <ol className="list-decimal space-y-1 pl-5 text-sm text-ink">
                        {template.steps.map((step, index) => (
                          <li key={index}>
                            {step.action === "send_email"
                              ? "Send template email"
                              : `Add note to the record: ${step.text}`}
                          </li>
                        ))}
                      </ol>
                    </div>

                    {canWrite ? (
                      <div className="mt-auto">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => openTemplate(template)}
                          className="min-h-11"
                        >
                          Use this template
                        </Button>
                      </div>
                    ) : null}
                  </CardBody>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>

      {automations.length > 0 ? (
        <h2 className="mb-3 text-base font-semibold text-ink">Your automations</h2>
      ) : null}

      {automations.length === 0 ? (
        <Card>
          <CardBody>
            <EmptyState
              icon={Workflow}
              title="No automations yet"
              description="Create one to send a saved template email or add a note when a trigger happens."
              action={
                canWrite ? (
                  <Button
                    variant="primary"
                    size="sm"
                    icon={<Plus aria-hidden className="size-4" />}
                    onClick={openCreate}
                    className="min-h-11"
                  >
                    New automation
                  </Button>
                ) : undefined
              }
            />
          </CardBody>
        </Card>
      ) : (
        <ul className="space-y-3">
          {automations.map((automation) => (
            <li key={automation.id}>
              <Card>
                <CardBody className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-semibold text-ink">{automation.name}</h2>
                      <Badge tone={automation.active ? "ok" : "neutral"}>
                        {automation.active ? "On" : "Off"}
                      </Badge>
                    </div>
                    <p className="text-sm text-muted">
                      {automationSummary(automation, templateNames, stageNames)}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
                    <OptimisticSwitch
                      label={`Turn ${automation.name} ${automation.active ? "off" : "on"}`}
                      value={automation.active}
                      disabled={!canWrite}
                      disabledReason={AUTOMATION_FORM.notAdmin}
                      save={async (next) => toggleAutomationAction(automation.id, next)}
                      successToast={(next): ToastInput =>
                        next
                          ? {
                              type: "success",
                              title: "Automation turned on",
                              message: `${automation.name} will run when its trigger happens.`,
                            }
                          : {
                              type: "success",
                              title: "Automation turned off",
                              message: `${automation.name} will not run.`,
                            }
                      }
                    />
                    {canWrite ? (
                      <>
                        <Button
                          size="sm"
                          variant="secondary"
                          icon={<Pencil aria-hidden className="size-4" />}
                          onClick={() => openEdit(automation)}
                          className="min-h-11"
                        >
                          Edit
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          icon={<Trash2 aria-hidden className="size-4" />}
                          onClick={() => setDeleting(automation)}
                          className="min-h-11"
                        >
                          Delete
                        </Button>
                      </>
                    ) : null}
                  </div>
                </CardBody>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <AutomationRunLog
        entries={runLog}
        hasMore={runLogHasMore}
        page={runLogPage}
        timeZone={timeZone}
      />

      {formOpen ? (
        <AutomationFormModal
          key={editing?.id ?? templateForForm?.id ?? "new"}
          automation={editing}
          template={templateForForm}
          templates={templates}
          stages={stages}
          existingAutomations={automations}
          onClose={closeForm}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete this automation?"
        description={
          deleting
            ? `${deleting.name} will stop running and its step log will be removed.`
            : ""
        }
        confirmLabel="Delete automation"
        onConfirm={confirmDelete}
        onClose={() => setDeleting(null)}
      />
    </>
  );
}
