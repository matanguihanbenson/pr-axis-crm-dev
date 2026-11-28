"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@astryxdesign/core/Icon";
import { Archive, CircleCheck, Pause, Play, RotateCcw, TriangleAlert, X } from "lucide-react";
import { changeManyTenantStatuses } from "@/app/(admin)/admin/clients/actions";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { useSelection } from "@/components/shared/DataTableSelection";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import type { TenantStatus } from "@/lib/db/types";
import { cn } from "@/lib/utils/cn";

type Pending = { status: TenantStatus; label: string; verb: string; action: string };

type Outcome = {
  message: string;
  failures: Array<{ name: string; error: string }>;
};

export function BulkActionsBar({
  targets,
  tab,
}: {
  targets: Array<{ id: string; name: string; status: TenantStatus }>;
  tab: "clients" | "offboarded";
}) {
  const router = useRouter();
  const { selected, clear } = useSelection();
  const [pending, setPending] = useState<Pending | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [busy, startTransition] = useTransition();
  const toast = useToast();

  const chosen = targets.filter((target) => selected.has(target.id));
  if (chosen.length === 0 && !outcome) return null;

  // A status action that every chosen client already has would write audit
  // rows for nothing, so it stays disabled until it can change something.
  const canPause = chosen.some((target) => target.status !== "paused");
  const canResume = chosen.some((target) => target.status !== "active");
  const noun = chosen.length === 1 ? "client" : "clients";

  return (
    <div className="mb-3 rounded-card border border-accent/40 bg-accent/5">
      {chosen.length > 0 ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
          <span className="flex items-center gap-2 text-xs">
            <span className="flex size-5 items-center justify-center rounded-full bg-accent/15 font-semibold tabular-nums text-accent">
              {chosen.length}
            </span>
            <span className="font-medium text-ink">selected</span>
          </span>
          <span aria-hidden="true" className="h-4 border-l border-accent/30" />

          <span className="flex flex-wrap items-center gap-2">
            {tab === "offboarded" ? (
              <Button
                size="sm"
                variant="secondary"
                disabled={busy}
                icon={<Icon icon={RotateCcw} size="xsm" />}
                onClick={() =>
                  setPending({ status: "active", label: "Restore", verb: "restored", action: "restores" })
                }
              >
                Restore
              </Button>
            ) : (
              <>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy || !canPause}
                  icon={<Icon icon={Pause} size="xsm" />}
                  onClick={() =>
                    setPending({ status: "paused", label: "Pause", verb: "paused", action: "pauses" })
                  }
                >
                  Pause
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy || !canResume}
                  icon={<Icon icon={Play} size="xsm" />}
                  onClick={() =>
                    setPending({ status: "active", label: "Resume", verb: "resumed", action: "resumes" })
                  }
                >
                  Resume
                </Button>
              </>
            )}
          </span>

          <span className="ml-auto flex items-center gap-3">
            {tab === "offboarded" ? null : (
              <>
                <Button
                  size="sm"
                  variant="danger"
                  disabled={busy}
                  icon={<Icon icon={Archive} size="xsm" />}
                  onClick={() =>
                    setPending({
                      status: "offboarded",
                      label: "Offboard",
                      verb: "offboarded",
                      action: "offboards",
                    })
                  }
                >
                  Offboard
                </Button>
                <span aria-hidden="true" className="h-4 border-l border-hairline" />
              </>
            )}
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              icon={<Icon icon={X} size="xsm" />}
              onClick={clear}
            >
              Clear selection
            </Button>
          </span>
        </div>
      ) : null}

      {outcome ? (
        <div
          role="status"
          className={cn(
            "flex flex-wrap items-start gap-x-3 gap-y-1 px-3 py-2 text-xs",
            chosen.length > 0 && "border-t border-hairline",
          )}
        >
          <span className="flex items-start gap-2">
            <Icon
              icon={outcome.failures.length > 0 ? TriangleAlert : CircleCheck}
              size="xsm"
              color={outcome.failures.length > 0 ? "error" : "success"}
              className="mt-0.5 shrink-0"
            />
            <span className="text-ink">{outcome.message}</span>
          </span>
          {outcome.failures.length > 0 ? (
            <ul className="w-full space-y-1 pl-6 text-danger">
              {outcome.failures.map((failure) => (
                <li key={failure.name}>
                  {failure.name}: {failure.error}
                </li>
              ))}
            </ul>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            className="ml-auto"
            onClick={() => setOutcome(null)}
          >
            Dismiss
          </Button>
        </div>
      ) : null}

      <ConfirmDialog
        open={pending !== null}
        title={`${pending?.label ?? "Update"} ${chosen.length} ${noun}?`}
        description={`This ${pending?.action ?? "updates"} ${chosen.length} ${noun}. Every client is written to the audit log.`}
        confirmLabel={pending?.label ?? "Confirm"}
        destructive={pending?.status === "offboarded"}
        onClose={() => setPending(null)}
        onConfirm={() => {
          if (!pending) return;
          startTransition(async () => {
            const result = await changeManyTenantStatuses(
              chosen.map((target) => ({ id: target.id, name: target.name })),
              pending.status,
            );
            const verb = pending.verb;
            const message =
              result.failures.length === 0
                ? `${result.updated} ${result.updated === 1 ? "client" : "clients"} ${verb}.`
                : `${result.updated} ${result.updated === 1 ? "client" : "clients"} ${verb}, ${result.failures.length} failed.`;
            setOutcome({ message, failures: result.failures });
            toast.show(
              result.failures.length === 0
                ? { type: "success", title: message }
                : {
                    type: "error",
                    title: `Could not ${pending.verb} every client`,
                    message: `${message} First error: ${result.failures[0]?.error ?? "No detail was returned."}`,
                  },
            );
            clear();
            router.refresh();
          });
        }}
      />
    </div>
  );
}
