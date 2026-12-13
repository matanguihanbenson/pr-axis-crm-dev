"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Checkbox, Input, Select } from "@/components/ui/Input";
import { Modal } from "@/components/shared/Modal";
import { useToast } from "@/components/shared/useToast";
import {
  createPipelineAction,
  createStageAction,
  deletePipelineAction,
  deleteStageAction,
  makeDefaultPipelineAction,
  renamePipelineAction,
  setCurrencyAction,
  setPipelineArchivedAction,
  updateStageAction,
} from "@/app/(client)/pipeline/actions";
import type { Pipeline, PipelineStage } from "@/lib/db/types";
import { toastFailed } from "@/lib/toast";

export function ManagePipelinesDialog({
  open,
  onClose,
  pipelines,
  archivedPipelines,
  stagesByPipeline,
  currency,
  maxPipelines,
}: {
  open: boolean;
  onClose: () => void;
  pipelines: Pipeline[];
  archivedPipelines: Pipeline[];
  stagesByPipeline: Record<string, PipelineStage[]>;
  currency: string | null;
  maxPipelines: number;
}) {
  const router = useRouter();
  const toast = useToast();
  const [selected, setSelected] = useState(pipelines[0]?.id ?? "");
  const [currencyCode, setCurrencyCode] = useState(currency ?? "");
  const [newPipeline, setNewPipeline] = useState("");
  const [newStage, setNewStage] = useState("");
  const [names, setNames] = useState<Record<string, string>>({});
  const [stageNames, setStageNames] = useState<Record<string, string>>({});
  const [destinations, setDestinations] = useState<Record<string, string>>({});
  const [pending, setPending] = useState<string | null>(null);

  const stages = stagesByPipeline[selected] ?? [];

  async function run(key: string, action: () => Promise<{ error: string | null }>, success: string) {
    setPending(key);
    try {
      const result = await action();
      if (result.error) {
        toast.show(toastFailed(key, result.error));
        return false;
      }
      toast.success(success);
      router.refresh();
      return true;
    } finally {
      setPending(null);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Manage pipelines"
      description="A pipeline is a board with its own stages. Structure changes affect everyone's board."
      width="47.5rem"
    >
      <div className="space-y-6">
        <section className="space-y-2">
          <h3 className="text-sm font-medium text-ink">Board currency</h3>
          <p className="text-xs text-muted">
            Values on cards, in the list and in column totals use this currency. A value in another
            currency converts once when it is saved.
          </p>
          <div className="flex items-end gap-2">
            <Input
              label="Currency code"
              value={currencyCode}
              onChange={(event) => setCurrencyCode(event.target.value.toUpperCase())}
              placeholder="USD"
              maxLength={3}
              className="w-40"
            />
            <Button
              variant="primary"
              disabled={pending === "currency" || !/^[A-Za-z]{3}$/.test(currencyCode.trim())}
              onClick={() =>
                run("currency", () => setCurrencyAction(currencyCode), "Currency saved")
              }
            >
              {pending === "currency" ? "Saving" : "Save currency"}
            </Button>
          </div>
        </section>

        <section className="space-y-2 border-t border-hairline pt-4">
          <h3 className="text-sm font-medium text-ink">Pipelines</h3>
          <p className="text-xs text-muted">
            {pipelines.length} of {maxPipelines} non-archived pipelines. Archived pipelines do not
            count until they are restored.
          </p>

          <ul className="divide-y divide-hairline rounded-control border border-hairline">
            {pipelines.map((pipeline) => (
              <li key={pipeline.id} className="space-y-2 px-3 py-2">
                <div className="flex flex-wrap items-end gap-2">
                  <Input
                    label="Name"
                    isLabelHidden
                    value={names[pipeline.id] ?? pipeline.name}
                    onChange={(event) =>
                      setNames((current) => ({ ...current, [pipeline.id]: event.target.value }))
                    }
                    className="min-w-40 flex-1"
                  />
                  <Button
                    size="sm"
                    disabled={pending === `rename-${pipeline.id}`}
                    onClick={() =>
                      run(
                        `rename-${pipeline.id}`,
                        () =>
                          renamePipelineAction(
                            pipeline.id,
                            names[pipeline.id] ?? pipeline.name,
                          ),
                        "Pipeline renamed",
                      )
                    }
                  >
                    Rename
                  </Button>
                  {pipeline.is_default ? (
                    <span className="pb-2 text-[0.6875rem] text-muted">Default</span>
                  ) : (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={pending === `default-${pipeline.id}`}
                      onClick={() =>
                        run(
                          `default-${pipeline.id}`,
                          () => makeDefaultPipelineAction(pipeline.id),
                          "Default pipeline changed",
                        )
                      }
                    >
                      Make default
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={pending === `archive-${pipeline.id}` || pipeline.is_default}
                    onClick={() =>
                      run(
                        `archive-${pipeline.id}`,
                        () => setPipelineArchivedAction(pipeline.id, true),
                        "Pipeline archived",
                      )
                    }
                  >
                    Archive
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setSelected(pipeline.id)}
                    aria-pressed={selected === pipeline.id}
                  >
                    Stages
                  </Button>
                </div>
              </li>
            ))}
            {archivedPipelines.map((pipeline) => (
              <li key={pipeline.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                <span className="min-w-0 flex-1 truncate text-sm text-muted">
                  {pipeline.name} (archived)
                </span>
                <Button
                  size="sm"
                  disabled={pending === `restore-${pipeline.id}`}
                  onClick={() =>
                    run(
                      `restore-${pipeline.id}`,
                      () => setPipelineArchivedAction(pipeline.id, false),
                      "Pipeline restored",
                    )
                  }
                >
                  Restore
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  disabled={pending === `delete-${pipeline.id}`}
                  onClick={() =>
                    run(
                      `delete-${pipeline.id}`,
                      () => deletePipelineAction(pipeline.id),
                      "Pipeline deleted",
                    )
                  }
                >
                  Delete
                </Button>
              </li>
            ))}
          </ul>

          <div className="flex items-end gap-2">
            <Input
              label="New pipeline"
              value={newPipeline}
              onChange={(event) => setNewPipeline(event.target.value)}
              placeholder="Jobs"
              className="min-w-40 flex-1"
            />
            <Button
              variant="primary"
              disabled={pending === "pipeline" || !newPipeline.trim() || pipelines.length >= maxPipelines}
              onClick={async () => {
                const ok = await run(
                  "pipeline",
                  () => createPipelineAction(newPipeline),
                  "Pipeline created",
                );
                if (ok) setNewPipeline("");
              }}
            >
              {pending === "pipeline" ? "Creating" : "Add pipeline"}
            </Button>
          </div>
        </section>

        <section className="space-y-2 border-t border-hairline pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-medium text-ink">Stages</h3>
            <Select
              label="Pipeline"
              isLabelHidden
              options={pipelines.map((pipeline) => ({
                value: pipeline.id,
                label: pipeline.name,
              }))}
              value={selected}
              onChange={setSelected}
              className="w-48"
            />
          </div>

          <ul className="divide-y divide-hairline rounded-control border border-hairline">
            {stages.map((stage) => (
              <li key={stage.id} className="space-y-2 px-3 py-2">
                <div className="flex flex-wrap items-end gap-2">
                  <Input
                    label="Stage name"
                    isLabelHidden
                    value={stageNames[stage.id] ?? stage.name}
                    onChange={(event) =>
                      setStageNames((current) => ({ ...current, [stage.id]: event.target.value }))
                    }
                    className="min-w-32 flex-1"
                  />
                  <Checkbox
                    label="Won"
                    defaultChecked={stage.is_won}
                    onChange={(isWon) =>
                      void updateStageAction(stage.id, {
                        isWon,
                        isLost: isWon ? false : stage.is_lost,
                      }).then(() => router.refresh())
                    }
                  />
                  <Checkbox
                    label="Lost"
                    defaultChecked={stage.is_lost}
                    onChange={(isLost) =>
                      void updateStageAction(stage.id, {
                        isLost,
                        isWon: isLost ? false : stage.is_won,
                      }).then(() => router.refresh())
                    }
                  />
                  <Button
                    size="sm"
                    disabled={pending === `stage-${stage.id}`}
                    onClick={() =>
                      run(
                        `stage-${stage.id}`,
                        () =>
                          updateStageAction(stage.id, {
                            name: stageNames[stage.id] ?? stage.name,
                          }),
                        "Stage updated",
                      )
                    }
                  >
                    Save
                  </Button>
                </div>
                {stages.length > 1 ? (
                  <div className="flex flex-wrap items-end gap-2">
                    <Select
                      label="Move its cards to"
                      options={[
                        { value: "", label: "Only if the stage is empty" },
                        ...stages
                          .filter((other) => other.id !== stage.id)
                          .map((other) => ({ value: other.id, label: other.name })),
                      ]}
                      value={destinations[stage.id] ?? ""}
                      onChange={(value) =>
                        setDestinations((current) => ({ ...current, [stage.id]: value }))
                      }
                      className="min-w-48 flex-1"
                    />
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={pending === `delete-stage-${stage.id}`}
                      onClick={() =>
                        run(
                          `delete-stage-${stage.id}`,
                          () => deleteStageAction(stage.id, destinations[stage.id] || null),
                          "Stage deleted",
                        )
                      }
                    >
                      Delete stage
                    </Button>
                  </div>
                ) : (
                  <p className="text-[0.6875rem] text-muted">A pipeline keeps at least one stage.</p>
                )}
              </li>
            ))}
          </ul>

          <div className="flex items-end gap-2">
            <Input
              label="New stage"
              value={newStage}
              onChange={(event) => setNewStage(event.target.value)}
              placeholder="Quoted"
              className="min-w-40 flex-1"
            />
            <Button
              disabled={pending === "stage" || !newStage.trim() || !selected}
              onClick={async () => {
                const ok = await run(
                  "stage",
                  () => createStageAction({ pipelineId: selected, name: newStage }),
                  "Stage added",
                );
                if (ok) setNewStage("");
              }}
            >
              {pending === "stage" ? "Adding" : "Add stage"}
            </Button>
          </div>
        </section>
      </div>
    </Modal>
  );
}
