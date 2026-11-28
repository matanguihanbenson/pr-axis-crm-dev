"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  changeTenantStatus,
  resetTenantDataAction,
} from "@/app/(admin)/admin/clients/actions";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Modal } from "@/components/shared/Modal";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { TOAST_COPY, toastFailed } from "@/lib/toast";

const COUNT_LABEL: Record<string, string> = {
  contacts: "contacts",
  messages: "messages",
  appointments: "appointments",
  forms: "forms",
  form_submissions: "form submissions",
  workflow_runs: "workflow runs",
};

export function DangerZone({
  tenantId,
  tenantName,
  status,
}: {
  tenantId: string;
  tenantName: string;
  status: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [report, setReport] = useState<Record<string, number> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const toast = useToast();
  const offboarded = status === "offboarded";

  async function resetAll() {
    setError(null);
    setPending(true);
    const result = await resetTenantDataAction(tenantId, typed);
    setPending(false);
    if (result.error || !result.report) {
      const detail = result.error ?? "The client data was not reset.";
      setError(detail);
      toast.show(toastFailed("reset the client data", detail));
      return;
    }
    toast.show(TOAST_COPY.clientDataReset(tenantName));
    setReport(result.report);
    setResetOpen(false);
    setTyped("");
    router.refresh();
  }

  return (
    <Card className="border-danger/40">
      <CardHeader title="Danger zone" />
      <CardBody className="space-y-3">
        <p className="text-sm text-muted">
          These actions affect the client's service. They are written to the audit log.
        </p>
        {error && !resetOpen ? (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button
            variant={offboarded ? "primary" : "danger"}
            onClick={() => {
              setError(null);
              setOpen(true);
            }}
          >
            {offboarded ? "Restore client" : "Offboard client"}
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              setError(null);
              setTyped("");
              setResetOpen(true);
            }}
          >
            Reset all client data
          </Button>
        </div>
      </CardBody>

      <ConfirmDialog
        open={open}
        title={offboarded ? "Restore this client?" : "Offboard this client?"}
        description={
          offboarded
            ? "This sets the client's status to Active and moves them back to the Clients tab."
            : `This sets the client's status to Offboarded and hides them from the client list. Their data is kept. You can bring them back by setting their status to Active.`
        }
        confirmLabel={offboarded ? "Restore client" : "Offboard client"}
        destructive={!offboarded}
        onClose={() => setOpen(false)}
        onConfirm={async () => {
          const result = await changeTenantStatus(tenantId, offboarded ? "active" : "offboarded");
          if (result.error) {
            setError(result.error);
            toast.show(
              toastFailed(offboarded ? "restore the client" : "offboard the client", result.error),
            );
            return;
          }
          toast.show(
            offboarded ? TOAST_COPY.clientRestored(tenantName) : TOAST_COPY.clientOffboarded(tenantName),
          );
          router.refresh();
        }}
      />

      <Modal
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title="Reset all client data"
        description={`Reset all data for ${tenantName}? This deletes every contact, message, appointment, form, and workflow run. The account, the users, the settings, and the modules stay. This cannot be undone.`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setResetOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={pending || typed.trim() !== tenantName}
              onClick={resetAll}
            >
              {pending ? "Resetting" : "Reset all data"}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input
            label={`Type ${tenantName} to confirm`}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
          {error ? (
            <p role="alert" className="text-xs text-danger">
              {error}
            </p>
          ) : null}
        </div>
      </Modal>

      <Modal
        open={report !== null}
        onClose={() => setReport(null)}
        title="Client data reset"
        description={`All contacts, messages, and appointments for ${tenantName} were deleted.`}
        footer={
          <Button variant="primary" onClick={() => setReport(null)}>
            Done
          </Button>
        }
      >
        <ul className="space-y-1 text-sm text-ink">
          {Object.entries(COUNT_LABEL).map(([key, label]) => (
            <li key={key}>
              {report?.[key] ?? 0} {label} deleted
            </li>
          ))}
        </ul>
      </Modal>
    </Card>
  );
}
