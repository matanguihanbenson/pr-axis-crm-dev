"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { regenerateClientCode, sendClientOnboardingLink } from "@/app/(admin)/admin/clients/actions";
import { CopyButton } from "@/components/shared/CopyButton";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Select } from "@/components/ui/Input";
import type { OnboardingState, OnboardingStep } from "@/lib/db/onboarding";
import type { TenantStatus } from "@/lib/db/types";
import { ONBOARDING_STEP_LABEL, onboardingStatusLabel } from "@/lib/onboarding";
import { formatDate } from "@/lib/utils/format";
import { TOAST_COPY, toastFailed } from "@/lib/toast";

const CHANNELS = [
  { value: "email", label: "Email" },
  { value: "sms", label: "SMS" },
  { value: "whatsapp", label: "WhatsApp" },
] as const;

type Channel = (typeof CHANNELS)[number]["value"];

export function OnboardingCard({
  tenantId,
  contactName,
  status,
  onboarding,
  channels,
}: {
  tenantId: string;
  contactName: string;
  status: TenantStatus;
  onboarding: OnboardingState;
  channels: { email: boolean; sms: boolean; whatsapp: boolean };
}) {
  const router = useRouter();
  const toast = useToast();
  const [channel, setChannel] = useState<Channel>("email");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [sending, startSending] = useTransition();
  const [regenerating, startRegenerating] = useTransition();

  const invite = onboarding.invite;
  const expired = invite ? new Date(invite.expiresAt).getTime() < Date.now() : false;
  const phoneChannelsOff = !channels.sms || !channels.whatsapp;

  return (
    <Card>
      <CardHeader
        title="Onboarding"
        description="The link and code the client uses to fill in their details."
        info={
          <InfoPopover
            title="Onboarding"
            label="onboarding"
            body="The client's onboarding. Send them the link and the code, and they answer a few things on their own page. When they submit, the tenant is Ready for review, and you approve it in the Review section below."
          />
        }
      />
      <CardBody className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted">Status</span>
          <span className="text-sm text-ink">
            {onboardingStatusLabel(status, onboarding.status)}
          </span>
        </div>

        <div className="rounded-control border border-hairline bg-raised p-3">
          <p className="text-xs text-muted">Onboarding link</p>
          <p className="mt-1 break-all text-sm text-ink">{onboarding.link}</p>
          <div className="mt-2">
            <CopyButton value={onboarding.link} />
          </div>
        </div>

        <div className="rounded-control border border-hairline bg-raised p-3">
          <p className="text-xs text-muted">Access code</p>
          {invite ? (
            <>
              <p className="mt-1 font-mono text-lg tracking-widest text-ink">{invite.code}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <CopyButton value={invite.code} label="Copy code" />
                <span className={`text-xs ${expired ? "text-danger" : "text-muted"}`}>
                  {expired ? "Expired on" : "Expires on"} {formatDate(invite.expiresAt)}
                </span>
              </div>
            </>
          ) : (
            <p className="mt-1 text-sm text-muted">No live code. Regenerate one to send it again.</p>
          )}
        </div>

        <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
          <div>
            <dt className="text-xs text-muted">Link sent</dt>
            <dd className="text-sm text-ink">
              {onboarding.sentAt ? formatDate(onboarding.sentAt) : "Not sent yet"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Last opened</dt>
            <dd className="text-sm text-ink">
              {onboarding.openedAt ? formatDate(onboarding.openedAt) : "Not opened yet"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">
              {onboarding.submitCount > 1 ? "Updated on" : "Submitted"}
            </dt>
            <dd className="text-sm text-ink">
              {onboarding.submittedAt ? formatDate(onboarding.submittedAt) : "Not submitted yet"}
            </dd>
          </div>
        </dl>

        <div>
          <p className="text-xs font-medium text-muted">Steps completed</p>
          <ul className="mt-2 space-y-1.5">
            {onboarding.steps.map((step) => (
              <li key={step.step} className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-sm text-ink">
                  <span aria-hidden="true" className={step.completedAt ? "text-ok" : "text-muted"}>
                    {step.completedAt ? "✓" : "○"}
                  </span>
                  {ONBOARDING_STEP_LABEL[step.step as OnboardingStep]}
                </span>
                <span className="text-xs text-muted">
                  {step.completedAt ? formatDate(step.completedAt) : "Not done yet"}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="space-y-2 border-t border-hairline pt-4">
          <div className="flex flex-wrap items-end gap-2">
            <div className="w-40">
              <Select
                label="Send the link by"
                size="sm"
                options={CHANNELS.map((entry) => ({
                  value: entry.value,
                  label: entry.label,
                  disabled: !channels[entry.value],
                }))}
                value={channel}
                onChange={(next) => setChannel(next as Channel)}
              />
            </div>
            <Button
              variant="primary"
              disabled={sending}
              onClick={() => {
                setError(null);
                setNotice(null);
                startSending(async () => {
                  const result = await sendClientOnboardingLink(tenantId, channel);
                  setError(result.error);
                  setNotice(result.notice);
                  if (result.error) {
                    toast.show(toastFailed("send the onboarding link", result.error));
                    return;
                  }
                  const channelLabel = CHANNELS.find((entry) => entry.value === channel)?.label;
                  toast.show(TOAST_COPY.onboardingLinkSent(contactName, channelLabel ?? channel));
                  router.refresh();
                });
              }}
            >
              {sending ? "Sending..." : "Send onboarding link"}
            </Button>
            <Button
              variant="secondary"
              disabled={regenerating}
              onClick={() => {
                setError(null);
                setNotice(null);
                startRegenerating(async () => {
                  const result = await regenerateClientCode(tenantId, channel);
                  setError(result.error);
                  setNotice(result.notice);
                  if (result.error) {
                    toast.show(toastFailed("regenerate the code", result.error));
                    return;
                  }
                  toast.show(TOAST_COPY.codeRegenerated());
                  router.refresh();
                });
              }}
            >
              {regenerating ? "Creating..." : "Regenerate code"}
            </Button>
          </div>
          {phoneChannelsOff ? (
            <p className="text-xs text-muted">
              Set up the phone provider to enable SMS and WhatsApp.
            </p>
          ) : null}
          {error ? (
            <p role="alert" className="text-xs text-danger">
              {error}
            </p>
          ) : null}
          {notice ? <p className="text-xs text-ok">{notice}</p> : null}
        </div>
      </CardBody>
    </Card>
  );
}
