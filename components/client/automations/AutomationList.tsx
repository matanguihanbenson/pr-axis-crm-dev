"use client";

import { useMemo, useState } from "react";
import { Pencil, Plus, Trash2, Workflow } from "lucide-react";
import { SearchField } from "@/components/shared/SearchField";
import { EmptyState } from "@/components/shared/EmptyState";
import { OptimisticSwitch } from "@/components/shared/OptimisticSwitch";
import { useToast } from "@/components/shared/useToast";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { Select } from "@/components/ui/Input";
import { toggleAutomationAction } from "@/app/(client)/automations/actions";
import { AUTOMATION_FORM } from "@/lib/automations";
import type { AutomationRunLogEntry } from "@/lib/automation-run-log";
import {
  automationEmptyLine,
  automationLastRun,
  automationTemplateLine,
  automationTriggerPlain,
  filterAutomations,
} from "@/lib/automation-list";
import type { Automation } from "@/lib/db/automations";
import { listCountLine } from "@/lib/list-count";
import type { ToastInput } from "@/lib/toast";
import { formatDateTime } from "@/lib/utils/format";

const STATUS_OPTIONS = [
  { value: "", label: "All" },
  { value: "on", label: "On" },
  { value: "off", label: "Off" },
];

const OUTCOME_TONE = {
  neutral: "text-muted",
  ok: "text-ink",
  warn: "text-warn",
  danger: "text-danger",
} as const;

export function AutomationList({
  automations,
  templateNames,
  stageNames,
  lastRuns,
  canWrite,
  timeZone,
  onCreate,
  onEdit,
  onDelete,
}: {
  automations: Automation[];
  templateNames: Record<string, string>;
  stageNames: Record<string, string>;
  lastRuns: Record<string, AutomationRunLogEntry | null>;
  canWrite: boolean;
  timeZone: string;
  onCreate: () => void;
  onEdit: (automation: Automation) => void;
  onDelete: (automation: Automation) => void;
}) {
  const toast = useToast();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const shown = useMemo(
    () => filterAutomations(automations, { query, status, templateNames }),
    [automations, query, status, templateNames],
  );
  const countLine = listCountLine({
    shown: shown.length,
    total: automations.length,
    one: "automation",
    many: "automations",
  });

  if (automations.length === 0) {
    return (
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
                  onClick={onCreate}
                  className="min-h-11"
                >
                  New automation
                </Button>
              ) : undefined
            }
          />
        </CardBody>
      </Card>
    );
  }

  return (
    <section className="space-y-3" aria-labelledby="your-automations-heading">
      <div>
        <h2 id="your-automations-heading" className="text-base font-semibold text-ink">
          Your automations
        </h2>
        <p className="text-sm text-muted" aria-live="polite">
          {countLine}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,10rem)]">
        <SearchField
          label="Search automations"
          showLabel
          value={query}
          onChange={setQuery}
          placeholder="Automation or template name"
          className="min-w-0"
        />
        <Select
          label="On or off"
          value={status}
          options={STATUS_OPTIONS}
          onChange={setStatus}
          className="min-w-0"
        />
      </div>

      {shown.length === 0 ? (
        <Card>
          <CardBody>
            <p className="text-sm text-muted">
              {automationEmptyLine({ total: automations.length, query, status })}
            </p>
          </CardBody>
        </Card>
      ) : (
        <ul className="space-y-3">
          {shown.map((automation) => {
            const lastRun = automationLastRun(lastRuns[automation.id]);
            return (
              <li key={automation.id}>
                <Card>
                  <CardBody className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold wrap-anywhere text-ink">
                          {automation.name}
                        </h3>
                        <Badge tone={automation.active ? "ok" : "neutral"}>
                          {automation.active ? "On" : "Off"}
                        </Badge>
                      </div>
                      <p className="text-sm wrap-anywhere text-ink">
                        Trigger: {automationTriggerPlain(automation, stageNames)}
                      </p>
                      <p className="text-sm wrap-anywhere text-muted">
                        Template: {automationTemplateLine(automation, templateNames)}
                      </p>
                      <p className="text-sm wrap-anywhere">
                        <span className="text-muted">Last run: </span>
                        {lastRun.at ? (
                          <>
                            <time dateTime={lastRun.at} className="tabular-nums text-muted">
                              {formatDateTime(lastRun.at, timeZone)}
                            </time>{" "}
                            <span className={OUTCOME_TONE[lastRun.tone]}>{lastRun.label}</span>
                          </>
                        ) : (
                          <span className="text-muted">{lastRun.label}</span>
                        )}
                      </p>
                      {lastRun.detail ? (
                        <p className="text-xs wrap-anywhere text-muted">{lastRun.detail}</p>
                      ) : null}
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
                            onClick={() => onEdit(automation)}
                            className="min-h-11"
                          >
                            Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            icon={<Trash2 aria-hidden className="size-4" />}
                            onClick={() => onDelete(automation)}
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
            );
          })}
        </ul>
      )}
    </section>
  );
}
