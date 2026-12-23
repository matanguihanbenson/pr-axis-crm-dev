"use client";

import { useState } from "react";
import { Webhook } from "lucide-react";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { Modal } from "@/components/shared/Modal";
import { OptimisticSwitch } from "@/components/shared/OptimisticSwitch";
import { useToast } from "@/components/shared/useToast";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Checkbox, Input, PasswordInput } from "@/components/ui/Input";
import {
  addWebhookEndpointAction,
  removeWebhookEndpointAction,
  sendWebhookTestAction,
  setWebhookEndpointActiveAction,
} from "@/app/(client)/settings/integrations/webhook-actions";
import type { TenantWebhookEndpoint } from "@/lib/db/webhooks";
import { formatDate } from "@/lib/utils/format";
import {
  WEBHOOK,
  WEBHOOK_EVENTS,
  WEBHOOK_EVENT_LABELS,
  webhookFailureWords,
  type WebhookEvent,
} from "@/lib/webhooks";

/**
 * The owner's webhook list. Every press waits for the server; the switch is the
 * one shared optimistic control, so each endpoint keeps its own pending state.
 */
export function WebhooksCard({ endpoints }: { endpoints: TenantWebhookEndpoint[] }) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [secret, setSecret] = useState("");
  const [events, setEvents] = useState<WebhookEvent[]>(["contact.created"]);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = useState<TenantWebhookEndpoint | null>(null);

  function openDialog() {
    setName("");
    setUrl("");
    setSecret("");
    setEvents(["contact.created"]);
    setError(null);
    setOpen(true);
  }

  async function save() {
    setError(null);
    setPending("save");
    try {
      const result = await addWebhookEndpointAction({ name, url, secret, events });
      if (result.error) {
        setError(result.error);
        toast.error("Not saved", result.error);
        return;
      }
      toast.success(WEBHOOK.saved, WEBHOOK.savedDetail);
      setOpen(false);
      router.refresh();
    } catch {
      setError(WEBHOOK.failed);
      toast.error("Not saved", WEBHOOK.failed);
    } finally {
      setPending(null);
    }
  }

  async function sendTest(endpoint: TenantWebhookEndpoint) {
    setPending(`test:${endpoint.id}`);
    try {
      const result = await sendWebhookTestAction(endpoint.id);
      if (result.error) {
        toast.error(WEBHOOK.testFailed, result.error);
        router.refresh();
        return;
      }
      toast.success(WEBHOOK.testSent, WEBHOOK.testSentDetail);
      router.refresh();
    } catch {
      toast.error(WEBHOOK.testFailed, WEBHOOK.notFound);
    } finally {
      setPending(null);
    }
  }

  async function remove(endpoint: TenantWebhookEndpoint) {
    setPending(`remove:${endpoint.id}`);
    try {
      const result = await removeWebhookEndpointAction(endpoint.id);
      if (result.error) {
        toast.error("Not removed", result.error);
        return;
      }
      toast.success(WEBHOOK.removed, endpoint.name);
      setRemoveTarget(null);
      router.refresh();
    } catch {
      toast.error("Not removed", WEBHOOK.removeFailed);
    } finally {
      setPending(null);
    }
  }

  return (
    <Card>
      <CardHeader
        title={WEBHOOK.cardTitle}
        description={WEBHOOK.cardBody}
        icon={<Webhook className="size-4" aria-hidden />}
        action={
          <Button type="button" size="sm" variant="secondary" className="min-h-11" onClick={openDialog}>
            {WEBHOOK.add}
          </Button>
        }
      />
      <CardBody className="space-y-3 border-t border-hairline pt-4">
        <div className="flex items-start gap-2">
          <InfoPopover title={WEBHOOK.cardTitle} label="About webhooks" body={WEBHOOK.info} />
          <p className="min-w-0 text-xs text-muted">{WEBHOOK.missingEvents}</p>
        </div>

        {endpoints.length === 0 ? (
          <p className="text-xs text-muted">{WEBHOOK.empty}</p>
        ) : (
          <ul className="divide-y divide-hairline rounded-control border border-hairline">
            {endpoints.map((endpoint) => (
              <li key={endpoint.id} className="space-y-2 px-3 py-3 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium text-ink wrap-anywhere">{endpoint.name}</p>
                      <Badge tone={endpoint.active ? "ok" : "neutral"}>
                        {endpoint.active ? WEBHOOK.active : WEBHOOK.paused}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted wrap-anywhere">{endpoint.url}</p>
                    <p className="text-xs text-muted wrap-anywhere">
                      {endpoint.events.length === 0
                        ? WEBHOOK.none
                        : endpoint.events.map((event) => WEBHOOK_EVENT_LABELS[event]).join(", ")}
                    </p>
                    <p className="text-xs tabular-nums text-muted">
                      {WEBHOOK.lastSend}:{" "}
                      {endpoint.lastSentAt
                        ? formatDate(endpoint.lastSentAt.slice(0, 10), "UTC")
                        : WEBHOOK.never}
                    </p>
                    <p className="text-xs text-muted wrap-anywhere">
                      {WEBHOOK.lastFailure}: {webhookFailureWords(endpoint.lastFailureReason)}
                    </p>
                  </div>
                  <OptimisticSwitch
                    label={`${endpoint.name} ${endpoint.active ? WEBHOOK.active : WEBHOOK.paused}`}
                    value={endpoint.active}
                    save={async (next) => {
                      const result = await setWebhookEndpointActiveAction(endpoint.id, next);
                      return { enabled: next, error: result.error };
                    }}
                    successToast={(next) => ({
                      type: "success",
                      title: next ? WEBHOOK.active : WEBHOOK.paused,
                      message: endpoint.name,
                    })}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="min-h-11 sm:min-h-0"
                    isLoading={pending === `test:${endpoint.id}`}
                    disabled={pending !== null}
                    onClick={() => void sendTest(endpoint)}
                  >
                    {WEBHOOK.test}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="min-h-11 sm:min-h-0"
                    disabled={pending !== null}
                    onClick={() => setRemoveTarget(endpoint)}
                  >
                    {WEBHOOK.remove}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {error ? (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        ) : null}
      </CardBody>

      <Modal
        open={open}
        onClose={() => {
          if (!pending) setOpen(false);
        }}
        title={WEBHOOK.modalTitle}
        description={WEBHOOK.modalBody}
        width="30rem"
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={pending !== null}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              isLoading={pending === "save"}
              disabled={pending !== null}
              onClick={() => void save()}
            >
              {pending === "save" ? WEBHOOK.saving : WEBHOOK.save}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input
            label={WEBHOOK.name}
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={80}
            hint={WEBHOOK.nameHint}
          />
          <Input
            label={WEBHOOK.url}
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            maxLength={500}
            inputMode="url"
            hint={WEBHOOK.urlHint}
          />
          <PasswordInput
            label={WEBHOOK.secret}
            value={secret}
            onChange={(event) => setSecret(event.target.value)}
            maxLength={200}
            hint={WEBHOOK.secretHint}
          />
          <div className="space-y-2">
            <p className="text-sm font-medium text-ink">{WEBHOOK.events}</p>
            <p className="text-xs text-muted">{WEBHOOK.eventsHint}</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {WEBHOOK_EVENTS.map((event) => (
                <Checkbox
                  key={event}
                  label={WEBHOOK_EVENT_LABELS[event]}
                  defaultChecked={events.includes(event)}
                  onChange={(checked) =>
                    setEvents((current) =>
                      checked ? [...current, event] : current.filter((item) => item !== event),
                    )
                  }
                />
              ))}
            </div>
          </div>
          {error ? (
            <p role="alert" className="text-xs text-danger">
              {error}
            </p>
          ) : null}
        </div>
      </Modal>

      <ConfirmDialog
        open={removeTarget !== null}
        title={WEBHOOK.removeTitle}
        description={WEBHOOK.removeBody}
        confirmLabel={WEBHOOK.removeConfirm}
        destructive
        onConfirm={async () => {
          if (removeTarget) await remove(removeTarget);
        }}
        onClose={() => setRemoveTarget(null)}
      />
    </Card>
  );
}
