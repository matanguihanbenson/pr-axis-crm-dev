"use client";

import { PhoneInput } from "@/components/ui/PhoneInput";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  completeOnboardingForAdmin,
  messageTenantClient,
  resetTenantOnboardingAction,
} from "@/app/(admin)/admin/clients/actions";
import { ActionPanel } from "@/components/admin/clients/admin-actions/ActionPanel";
import { CopyButton } from "@/components/shared/CopyButton";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Modal } from "@/components/shared/Modal";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/Input";
import { TOAST_COPY, toastFailed } from "@/lib/toast";
import { LifeBuoy } from "lucide-react";

type Channel = "email" | "sms" | "whatsapp";
const CHANNEL_LABEL: Record<Channel, string> = {
  email: "Email",
  sms: "SMS",
  whatsapp: "WhatsApp",
};

export type OnboardingDefaults = {
  businessName: string;
  businessAddress: string;
  timezone: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  businessPhone: string;
  logoUrl: string;
  brandColor: string;
  missedCallCopy: string;
  instantReplyCopy: string;
};

export function SupportGroup({
  tenantId,
  businessName,
  defaults,
  channels,
}: {
  tenantId: string;
  businessName: string;
  defaults: OnboardingDefaults;
  channels: Record<Channel, boolean>;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const availableChannels = (Object.keys(CHANNEL_LABEL) as Channel[]).filter(
    (value) => channels[value],
  );

  const [messageOpen, setMessageOpen] = useState(false);
  const [channel, setChannel] = useState<Channel>(availableChannels[0] ?? "email");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");

  const [resetOpen, setResetOpen] = useState(false);
  const [resetResult, setResetResult] = useState<{ link: string; code: string } | null>(null);

  const [completeOpen, setCompleteOpen] = useState(false);
  const [step, setStep] = useState(1);
  const [form, setForm] = useState<OnboardingDefaults>(defaults);

  function set<K extends keyof OnboardingDefaults>(key: K, value: OnboardingDefaults[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function sendMessage() {
    setError(null);
    setPending(true);
    const result = await messageTenantClient({
      tenantId,
      channel,
      subject: channel === "email" ? subject : undefined,
      message: body,
    });
    setPending(false);
    if (result.error) {
      setError(result.error);
      toast.show(toastFailed("send the message", result.error));
      return;
    }
    toast.show(TOAST_COPY.clientMessageSent(result.contact ?? "", result.channel ?? ""));
    setMessageOpen(false);
    setBody("");
    setSubject("");
  }

  async function resetOnboarding() {
    setError(null);
    setPending(true);
    const result = await resetTenantOnboardingAction(tenantId);
    setPending(false);
    if (result.error || !result.link || !result.code) {
      const detail = result.error ?? "Onboarding was not reset.";
      setError(detail);
      toast.show(toastFailed("reset onboarding", detail));
      return;
    }
    toast.show(TOAST_COPY.onboardingReset(businessName));
    setResetResult({ link: result.link, code: result.code });
    setResetOpen(false);
    router.refresh();
  }

  async function completeOnboarding() {
    setError(null);
    setPending(true);
    const result = await completeOnboardingForAdmin({
      tenantId,
      businessName: form.businessName,
      businessAddress: form.businessAddress || undefined,
      timezone: form.timezone || undefined,
      contactName: form.contactName,
      contactEmail: form.contactEmail,
      contactPhone: form.contactPhone || undefined,
      businessPhone: form.businessPhone || undefined,
      logoUrl: form.logoUrl || undefined,
      brandColor: form.brandColor || undefined,
      missedCallCopy: form.missedCallCopy,
      instantReplyCopy: form.instantReplyCopy,
    });
    setPending(false);
    if (result.error) {
      setError(result.error);
      toast.show(toastFailed("complete onboarding", result.error));
      return;
    }
    toast.show(TOAST_COPY.onboardingCompleted(businessName));
    setCompleteOpen(false);
    setStep(1);
    router.refresh();
  }

  const stepFields = [
    { title: "Business", content: (
      <div className="space-y-3">
        <Input label="Business name" value={form.businessName} onChange={(e) => set("businessName", e.target.value)} />
        <Input label="Business address" value={form.businessAddress} onChange={(e) => set("businessAddress", e.target.value)} />
        <Input label="Timezone" value={form.timezone} onChange={(e) => set("timezone", e.target.value)} />
      </div>
    ) },
    { title: "Branding", content: (
      <div className="space-y-3">
        <Input label="Logo URL" value={form.logoUrl} onChange={(e) => set("logoUrl", e.target.value)} />
        <Input label="Brand color" value={form.brandColor} onChange={(e) => set("brandColor", e.target.value)} />
      </div>
    ) },
    { title: "Contact", content: (
      <div className="space-y-3">
        <Input label="Contact name" value={form.contactName} onChange={(e) => set("contactName", e.target.value)} />
        <Input label="Contact email" type="email" value={form.contactEmail} onChange={(e) => set("contactEmail", e.target.value)} />
        <PhoneInput label="Contact phone" value={form.contactPhone} onChange={phoneValue => set("contactPhone", phoneValue)} />
        <PhoneInput label="Business phone" value={form.businessPhone} onChange={phoneValue => set("businessPhone", phoneValue)} />
      </div>
    ) },
    { title: "Services", content: (
      <div className="space-y-3">
        <Textarea label="Missed-call reply" value={form.missedCallCopy} onChange={(e) => set("missedCallCopy", e.target.value)} />
        <Textarea label="Instant reply" value={form.instantReplyCopy} onChange={(e) => set("instantReplyCopy", e.target.value)} />
      </div>
    ) },
  ];
  const activeStep = stepFields[step - 1]!;

  return (
    <ActionPanel
      icon={LifeBuoy}
      title="Support"
      description="Reach the client, or complete onboarding for them."
    >

      {error && !messageOpen && !resetOpen && !completeOpen ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => { setError(null); setMessageOpen(true); }}>
          Message the client
        </Button>
        <Button variant="secondary" disabled={pending} onClick={() => { setError(null); setResetOpen(true); }}>
          Reset onboarding
        </Button>
        <Button variant="secondary" onClick={() => { setError(null); setStep(1); setCompleteOpen(true); }}>
          Complete onboarding for the client
        </Button>
        <Button variant="secondary" href={`/admin/clients/${tenantId}/audit-log`}>
          View full audit log
        </Button>
      </div>

      <p className="text-xs text-muted">
        The audit log lists every action taken on this client, by an admin or by the client.
      </p>

      <Modal
        open={messageOpen}
        onClose={() => setMessageOpen(false)}
        title="Message the client"
        description={`Send ${businessName} a message. The body is not written to the audit log.`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setMessageOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button variant="primary" onClick={sendMessage} disabled={pending || body.trim().length === 0}>
              {pending ? "Sending" : "Send"}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Select
            label="Channel"
            value={channel}
            onChange={(value) => setChannel(value as Channel)}
            options={availableChannels.map((value) => ({
              value,
              label: CHANNEL_LABEL[value],
            }))}
          />
          {!channels.sms || !channels.whatsapp ? (
            <p className="text-xs text-muted">
              {!channels.sms && !channels.whatsapp
                ? "SMS and WhatsApp are unavailable until the phone provider is set up."
                : !channels.sms
                  ? "SMS is unavailable until the phone provider is set up."
                  : "WhatsApp is unavailable until the WhatsApp provider is set up."}
            </p>
          ) : null}
          {channel === "email" ? (
            <Input label="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
          ) : null}
          <Textarea label="Message" value={body} onChange={(e) => setBody(e.target.value)} />
          {error ? (
            <p role="alert" className="text-xs text-danger">
              {error}
            </p>
          ) : null}
        </div>
      </Modal>

      <ConfirmDialog
        open={resetOpen}
        title="Reset onboarding?"
        description={`Reset onboarding for ${businessName}? Their onboarding answers will be cleared, and they will get a new link and code to start over.`}
        confirmLabel="Reset onboarding"
        onClose={() => setResetOpen(false)}
        onConfirm={resetOnboarding}
      />

      <Modal
        open={resetResult !== null}
        onClose={() => setResetResult(null)}
        title="Onboarding reset"
        description="Send the client the new link and code."
        footer={
          <Button variant="primary" onClick={() => setResetResult(null)}>
            Done
          </Button>
        }
      >
        <div className="space-y-2 rounded-control border border-hairline px-3 py-2">
          <p className="text-xs text-muted">Onboarding link</p>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="break-all text-sm text-ink">{resetResult?.link}</p>
            <CopyButton value={resetResult?.link ?? ""} />
          </div>
          <p className="text-xs text-muted">Access code</p>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-sm text-ink">{resetResult?.code}</p>
            <CopyButton value={resetResult?.code ?? ""} />
          </div>
        </div>
      </Modal>

      <Modal
        open={completeOpen}
        onClose={() => setCompleteOpen(false)}
        title="Complete onboarding for the client"
        description={`Step ${step} of 4, ${activeStep.title.toLowerCase()}. The client will be told you completed this for them.`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setCompleteOpen(false)} disabled={pending}>
              Cancel
            </Button>
            {step > 1 ? (
              <Button variant="secondary" onClick={() => setStep(step - 1)} disabled={pending}>
                Back
              </Button>
            ) : null}
            {step < 4 ? (
              <Button variant="primary" onClick={() => setStep(step + 1)}>
                Next
              </Button>
            ) : (
              <Button variant="primary" onClick={completeOnboarding} disabled={pending}>
                {pending ? "Saving" : "Complete onboarding"}
              </Button>
            )}
          </>
        }
      >
        {activeStep.content}
        {error ? (
          <p role="alert" className="mt-3 text-xs text-danger">
            {error}
          </p>
        ) : null}
      </Modal>

    </ActionPanel>
  );
}
